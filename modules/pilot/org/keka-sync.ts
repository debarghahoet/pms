// "Sync from Keka", the dry run (API-403). An admin asks; this pulls Keka's departments and working employees (paged,
// 200 a page) and reports what an apply WOULD do against this workspace: who it would create, link or update, which
// departments Keka names that we don't have, and what needs a person's eye. It changes nothing and writes nothing
// (not even an event). An apply is a separate, later step, which is why a person who can't be placed is a flag here, never a guess.
//
// The database is read once, in one batch, and mapped in memory, so the count of employees never costs queries.
import type { PilotKekaSyncItem, PilotKekaSyncReport } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { forbidden, prepare, wsRead, type WsContext } from '@pms/workspace';
import { createKekaClient, type KekaClientOptions, kekaConfig, KekaError } from './keka-client.ts';
import { type DepartmentRow, type KekaEmployee, matchDepartment, parseKekaDepartment, parseKekaEmployee } from './keka-employee.ts';

/** 20 pages of 200 is 4000 people, inside Keka's 50 requests a minute. */
const MAX_EMPLOYEE_PAGES = 20;
const MAX_DEPARTMENT_PAGES = 5;
const MAX_ITEMS = 1000;

interface PersonRow {
  readonly id: string;
  readonly hr_system_id: string | null;
  readonly work_email: string;
  readonly status: string;
  readonly suspended: number;
  readonly display_name: string;
  readonly department_id: string | null;
}

/** Who can be a manager here: the apply's rule (`managerFor`). */
const canManage = (p: PersonRow): boolean => ['active', 'on_notice', 'pre_joining'].includes(p.status) && p.suspended === 0;
/** People who are still part of the workspace, so a Keka list that lacks them is news. */
const stillHere = (p: PersonRow): boolean => p.status === 'active' || p.status === 'on_notice';

export async function previewKekaSync(ctx: WsContext, options: KekaClientOptions = {}): Promise<PilotKekaSyncReport> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const config = kekaConfig(ctx.env);
  if (config === null) throw new AppError('CONFLICT_STATE', { details: { refusal: 'keka_not_configured' }, reason: 'keka_not_configured' });
  const client = createKekaClient(config, options);

  let rawDepartments: { items: unknown[]; truncated: boolean };
  let rawEmployees: { items: unknown[]; truncated: boolean };
  try {
    rawDepartments = await client.list('/hris/departments', MAX_DEPARTMENT_PAGES);
    rawEmployees = await client.list('/hris/employees?employmentStatus=Working', MAX_EMPLOYEE_PAGES);
  } catch (e) {
    if (e instanceof KekaError) {
      log.warn('keka.sync_preview_failed', { code: `keka_${e.code}`, ...(e.status === undefined ? {} : { status: e.status }) });
      // A refusal that retrying cannot fix is a 409 the screen can read; everything else is the usual 502.
      if (e.code === 'forbidden') throw new AppError('CONFLICT_STATE', { details: { refusal: 'keka_forbidden', keka: { status: e.status ?? 403 } }, reason: 'keka_forbidden' });
      throw new AppError('UPSTREAM_UNAVAILABLE', { reason: `keka_${e.code}`, details: { keka: e.code } });
    }
    throw e;
  }

  const [unitRows, personRows, overrideRows, podRows, positionRows, lineRows] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT id, name, hr_system_id FROM org_unit WHERE kind = 'department' AND archived = 0`),
    prepare(ctx.db, `SELECT id, hr_system_id, work_email, status, suspended, display_name, department_id FROM person`),
    prepare(ctx.db, `SELECT person_id, field FROM pilot_org_override`),
    prepare(ctx.db, `SELECT DISTINCT person_id FROM person_org_unit WHERE kind = 'pod' AND valid_to IS NULL`),
    prepare(ctx.db, `SELECT DISTINCT person_id FROM pilot_position_assignment`),
    prepare(
      ctx.db,
      `SELECT person_id, manager_person_id FROM reporting_line WHERE kind = 'primary' AND voided_at IS NULL
          AND valid_from <= :today AND (valid_to IS NULL OR valid_to > :today)`,
      { today: ctx.today },
    ),
  ]);
  const units = (unitRows ?? []) as unknown as DepartmentRow[];
  const people = (personRows ?? []) as unknown as PersonRow[];
  const byHr = new Map(people.flatMap((p) => (p.hr_system_id === null ? [] : [[p.hr_system_id, p] as const])));
  const byEmail = new Map(people.map((p) => [p.work_email.toLowerCase(), p] as const));
  const overrides = new Map<string, Set<string>>();
  for (const r of overrideRows ?? []) {
    const set = overrides.get(String(r.person_id)) ?? new Set<string>();
    set.add(String(r.field));
    overrides.set(String(r.person_id), set);
  }
  const hasPodOrPosition = new Set([...(podRows ?? []), ...(positionRows ?? [])].map((r) => String(r.person_id)));
  const managerOf = new Map((lineRows ?? []).map((r) => [String(r.person_id), String(r.manager_person_id)] as const));

  /** The apply's cycle rule, from the lines read in this batch: making `managerId` the manager of `personId` loops when `personId` is already above them. */
  const wouldLoop = (personId: string, managerId: string): boolean => {
    let at: string | undefined = managerId;
    for (let depth = 0; at !== undefined && depth < 100; depth += 1) {
      if (at === personId) return true;
      at = managerOf.get(at);
    }
    return false;
  };

  // Departments.
  const kekaDepartments = rawDepartments.items.map(parseKekaDepartment).filter((d) => d !== null && !d.archived);
  const missing: string[] = [];
  let matched = 0;
  for (const d of kekaDepartments) {
    if (d === null) continue;
    const m = matchDepartment(units, { departmentId: d.id, departmentName: d.name });
    if (m.kind === 'found') matched += 1;
    else if (missing.length < 100) missing.push(d.name.slice(0, 120));
  }

  // People.
  const employees = rawEmployees.items.map(parseKekaEmployee);
  const kekaIds = new Set(employees.flatMap((e) => (e === null ? [] : [e.id])));
  const counts = { create: 0, link: 0, update: 0, unchanged: 0, review: 0, skip: 0 };
  const items: PilotKekaSyncItem[] = [];
  const add = (e: KekaEmployee | null, action: PilotKekaSyncItem['action'], changes: PilotKekaSyncItem['changes'], flags: string[]): void => {
    counts[action] += 1;
    if (action !== 'unchanged' && items.length < MAX_ITEMS) {
      items.push({ hrSystemId: (e?.id ?? '').slice(0, 100), displayName: (e?.displayName ?? '').slice(0, 200), action, changes, flags: flags.slice(0, 10) });
    }
  };

  for (const e of employees) {
    if (e === null) {
      add(null, 'skip', [], ['unreadable']);
      continue;
    }
    let person = byHr.get(e.id) ?? null;
    let link = false;
    if (person === null && e.email !== null) {
      const mail = byEmail.get(e.email) ?? null;
      if (mail !== null && mail.hr_system_id !== null) {
        add(e, 'review', [], ['email_linked_elsewhere']);
        continue;
      }
      if (mail !== null) {
        person = mail;
        link = true;
      }
    }
    if (person !== null && person.status === 'exited') {
      add(e, 'review', [], ['rehire']);
      continue;
    }

    const dept = matchDepartment(units, e);
    const flags: string[] = [];
    const changes: ('department' | 'manager')[] = [];
    if (dept.kind === 'unmatched') flags.push('department_unmatched');
    if (dept.kind === 'unreadable') flags.push('department_unreadable');
    // The apply's rule: a manager here who has left or is suspended is unmatched; one not here yet is fine while Keka lists them.
    const hereManager = e.reportsToId === null ? null : (byHr.get(e.reportsToId) ?? null);
    const managerKnown = e.reportsToId === null || (hereManager === null ? kekaIds.has(e.reportsToId) : canManage(hereManager));
    if (!managerKnown) flags.push('manager_unmatched');

    if (person === null) {
      if (e.email === null || e.displayName === null) {
        add(e, 'review', [], ['missing_email_or_name']);
        continue;
      }
      if (dept.kind === 'found') changes.push('department');
      if (e.reportsToId !== null && managerKnown && hereManager !== null) changes.push('manager');
      add(e, flags.length > 0 ? 'review' : 'create', changes, flags);
      continue;
    }

    const set = overrides.get(person.id) ?? new Set<string>();
    if (dept.kind === 'found' && dept.id !== person.department_id) {
      if (set.has('department')) flags.push('override_department');
      else if (hasPodOrPosition.has(person.id) || set.has('pod') || set.has('position')) flags.push('department_move_blocked');
      else changes.push('department');
    }
    const kekaManager = hereManager !== null && canManage(hereManager) ? hereManager : null;
    if (kekaManager !== null && kekaManager.id !== managerOf.get(person.id)) {
      if (set.has('manager')) flags.push('override_manager');
      else if (wouldLoop(person.id, kekaManager.id)) flags.push('manager_cycle');
      else changes.push('manager');
    }
    if (flags.length > 0) add(e, 'review', changes, flags);
    else if (changes.length > 0) add(e, 'update', changes, flags);
    else if (link) add(e, 'link', changes, flags);
    else add(e, 'unchanged', changes, flags);
  }

  // People who are still here and linked to Keka, but absent from Keka's Working list: relieved there (or never listed). Nothing
  // else brings in an exit that arrived while Keka was refusing us, so the report names them. Only when the list was read whole.
  if (!rawEmployees.truncated) {
    for (const p of people) {
      if (p.hr_system_id === null || !stillHere(p) || kekaIds.has(p.hr_system_id)) continue;
      counts.review += 1;
      if (items.length < MAX_ITEMS) items.push({ hrSystemId: p.hr_system_id.slice(0, 100), displayName: p.display_name.slice(0, 200), action: 'review', changes: [], flags: ['not_working_in_keka'] });
    }
  }

  return {
    generatedAt: ctx.now,
    truncated: rawDepartments.truncated || rawEmployees.truncated,
    dryRun: true,
    departments: { inKeka: kekaDepartments.length, matched, missing },
    people: { inKeka: employees.length, ...counts },
    items,
  };
}
