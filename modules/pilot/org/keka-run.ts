// One plan for the preview (API-403) and the import (API-413), so what the preview counts is what the import does. The
// pilot's people are its members (keka-membership.ts) and everyone above a member (by Keka's `reportsTo`, to the top) who is
// not a member themselves. They are taken managers first, so a new person's manager already exists. Who each is here is
// decided by keka-match.ts. The database is read once, in one batch, and kept up to date in memory; nothing here costs a
// query per person but the writes themselves. The import never deactivates anyone.
import { normalEmail } from '@pms/access';
import type { PilotKekaSyncItem } from '@pms/contracts/api';
import { isAppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { allowedDomains, prepare, wsRead, wsWrite, type WsContext } from '@pms/workspace';
import { personaSignInOn } from './keka-client.ts';
import { type EventInfo, heldSummary, type PersonRow, planUpdate, provisionFromKeka, record, refusedSummary, writeUpdate } from './keka-apply.ts';
import type { DepartmentRow, KekaEmployee } from './keka-employee.ts';
import { matchKekaPerson, type MatchFinding, onCompanyDomain } from './keka-match.ts';
import { pilotDepartment, pilotMembership } from './keka-membership.ts';
import { clearMismatchStmt, type MismatchRow, mismatchRowsStmt, mismatchStmts } from './keka-mismatch.ts';

export type PilotRole = 'member' | 'manager';

export interface PersonState extends PersonRow {
  readonly display_name: string;
}

export interface RunState {
  readonly departments: readonly DepartmentRow[];
  readonly people: readonly PersonState[];
  readonly overrides: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  /** People with a pod, a position or a department headship, which a department move would strand. */
  readonly holdsWork: ReadonlySet<string>;
  /** Primary manager of each person who has one today. */
  readonly managerOf: ReadonlyMap<string, string>;
  /** What the latest import event of each Keka id said needs a look (`flagKey`), so the same thing is not logged again. */
  readonly logged: ReadonlyMap<string, string>;
  /** The open mismatches of each Keka id. */
  readonly mismatches: ReadonlyMap<string, readonly MismatchRow[]>;
}

/** The import's event type on the log. */
const IMPORT_EVENT = 'Import from Keka';
const flagKey = (flags: readonly string[]): string => [...flags].sort().join(',');

export async function readState(ctx: WsContext): Promise<RunState> {
  const [units, people, overrideRows, pods, positions, lines, heads, events, open] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT id, name, hr_system_id FROM org_unit WHERE kind = 'department' AND archived = 0`),
    prepare(ctx.db, `SELECT id, hr_system_id, work_email, employee_number, status, suspended, display_name, department_id FROM person`),
    prepare(ctx.db, `SELECT person_id, field, keka_value FROM pilot_org_override`),
    prepare(ctx.db, `SELECT DISTINCT person_id FROM person_org_unit WHERE kind = 'pod' AND valid_to IS NULL`),
    prepare(ctx.db, `SELECT DISTINCT person_id FROM pilot_position_assignment`),
    prepare(
      ctx.db,
      `SELECT person_id, manager_person_id FROM reporting_line WHERE kind = 'primary' AND voided_at IS NULL
          AND valid_from <= :today AND (valid_to IS NULL OR valid_to > :today)`,
      { today: ctx.today },
    ),
    prepare(ctx.db, `SELECT h.head_person_id AS person_id FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id WHERE h.valid_to IS NULL AND u.kind = 'department'`),
    prepare(
      ctx.db,
      `SELECT hr_system_id, details_json FROM pilot_keka_event
        WHERE rowid IN (SELECT MAX(rowid) FROM pilot_keka_event WHERE event_type = :type GROUP BY hr_system_id)`,
      { type: IMPORT_EVENT },
    ),
    mismatchRowsStmt(ctx),
  ]);
  const mismatches = new Map<string, MismatchRow[]>();
  for (const row of (open ?? []) as unknown as MismatchRow[]) mismatches.set(row.hr_system_id, [...(mismatches.get(row.hr_system_id) ?? []), row]);
  const overrides = new Map<string, Map<string, string | null>>();
  for (const r of overrideRows ?? []) {
    const of = overrides.get(String(r.person_id)) ?? new Map<string, string | null>();
    of.set(String(r.field), r.keka_value === null || r.keka_value === undefined ? null : String(r.keka_value));
    overrides.set(String(r.person_id), of);
  }
  return {
    departments: (units ?? []) as unknown as DepartmentRow[],
    people: (people ?? []) as unknown as PersonState[],
    overrides,
    mismatches,
    holdsWork: new Set([...(pods ?? []), ...(positions ?? []), ...(heads ?? [])].map((r) => String(r.person_id))),
    managerOf: new Map((lines ?? []).map((r) => [String(r.person_id), String(r.manager_person_id)] as const)),
    logged: new Map(
      (events ?? []).map((r) => {
        // This module wrote it: `flags` for a person written, `reason` for one held back.
        const d = JSON.parse(String(r.details_json)) as { flags?: string[]; reason?: string };
        return [String(r.hr_system_id), flagKey(d.flags ?? (d.reason === undefined ? [] : [d.reason]))] as const;
      }),
    ),
  };
}

export interface PilotPerson {
  readonly emp: KekaEmployee;
  readonly role: PilotRole;
}

/** The pilot's people by Keka id, each after their manager (a loop in Keka's lines is cut where it is found). */
export function pilotPeople(employees: readonly (KekaEmployee | null)[], scope: ReadonlySet<string>, today: string): ReadonlyMap<string, PilotPerson> {
  const working = new Map(employees.flatMap((e) => (e === null || e.relieved ? [] : [[e.id, e] as const])));
  const chosen = new Map<string, PilotPerson>();
  for (const emp of working.values()) if (pilotMembership(emp, scope, today).member) chosen.set(emp.id, { emp, role: 'member' });
  // The whole line above each member. One already chosen ends the walk: a member's own walk covers above them, and so did
  // whichever walk added a manager; a loop ends it the same way.
  for (const { emp } of [...chosen.values()]) {
    let above = emp.reportsToId;
    while (above !== null && !chosen.has(above)) {
      const manager = working.get(above);
      if (manager === undefined) break;
      chosen.set(manager.id, { emp: manager, role: 'manager' });
      above = manager.reportsToId;
    }
  }
  const ordered = new Map<string, PilotPerson>();
  const visiting = new Set<string>();
  for (const start of chosen.keys()) {
    // Walk up to the first one already placed (or already on this walk), then place from the top down.
    const chain: string[] = [];
    let at: string | null = start;
    while (at !== null && chosen.has(at) && !ordered.has(at) && !visiting.has(at)) {
      visiting.add(at);
      chain.push(at);
      at = chosen.get(at)?.emp.reportsToId ?? null;
    }
    for (const id of chain.reverse()) ordered.set(id, chosen.get(id) as PilotPerson);
  }
  return ordered;
}

export type RunAction = PilotKekaSyncItem['action'] | 'failed';

export interface RunEntry {
  readonly emp: KekaEmployee;
  readonly role: PilotRole;
  readonly action: RunAction;
  readonly changes: PilotKekaSyncItem['changes'];
  readonly flags: readonly string[];
  /** A new person, or a link, company code, department or manager applied. */
  readonly writes: boolean;
  /** What differs from Keka (keka-match.ts), kept for HR admins. */
  readonly findings: readonly MatchFinding[];
}

export interface RunResult {
  readonly entries: readonly RunEntry[];
  /** True when the query budget ran out before everyone was taken: another run carries on. */
  readonly stopped: boolean;
}

/** One person's writes cost at most this many queries (a create that is refused or fails, its event and their mismatches). */
const QUERIES_PER_PERSON = 5;

const canManage = (p: PersonState): boolean => ['active', 'on_notice', 'pre_joining'].includes(p.status) && p.suspended === 0;

/**
 * Takes every pilot person in order. With `apply` it writes each one (a batch a person, one `pilot_keka_event` for each
 * that changes or needs a look); without, it writes nothing and a person it would create is stood in for by a placeholder,
 * so their reports are judged as they would be.
 */
export async function runPilot(ctx: WsContext, people: ReadonlyMap<string, PilotPerson>, state: RunState, apply: boolean): Promise<RunResult> {
  const byHr = new Map(state.people.flatMap((p) => (p.hr_system_id === null ? [] : [[p.hr_system_id, p] as const])));
  const byEmail = new Map(state.people.map((p) => [normalEmail(p.work_email), p] as const));
  const byCode = new Map(state.people.flatMap((p) => (p.employee_number === null ? [] : [[p.employee_number, p] as const])));
  const managerOf = new Map(state.managerOf);
  const domains = allowedDomains(ctx.env);
  const remember = (p: PersonState): void => {
    if (p.hr_system_id !== null) byHr.set(p.hr_system_id, p);
    byEmail.set(normalEmail(p.work_email), p);
    if (p.employee_number !== null) byCode.set(p.employee_number, p);
  };

  /** Making `managerId` the manager of `personId` loops when `personId` is already above them. */
  const wouldLoop = (personId: string, managerId: string): boolean => {
    let at: string | undefined = managerId;
    for (let depth = 0; at !== undefined && depth < 100; depth += 1) {
      if (at === personId) return true;
      at = managerOf.get(at);
    }
    return false;
  };

  const taken = new Set<string>();
  const entries: RunEntry[] = [];

  /** Keka's manager as one of ours. Someone above the teams whose own manager is not Working in Keka has none here. */
  const managerFor = (emp: KekaEmployee, role: PilotRole): { manager: { id: string } | 'unmatched' | null; loop: boolean } => {
    if (emp.reportsToId === null) return { manager: null, loop: false };
    // A manager who is part of this run is expected here, whoever reports to them.
    const expected = role === 'member' || people.has(emp.reportsToId) ? 'unmatched' : null;
    const here = byHr.get(emp.reportsToId);
    if (here !== undefined) return { manager: canManage(here) ? { id: here.id } : expected, loop: false };
    // One of this run's people not yet taken: only a loop in Keka's lines puts a report before their manager.
    if (people.has(emp.reportsToId) && !taken.has(emp.reportsToId)) return { manager: null, loop: true };
    return { manager: expected, loop: false };
  };

  async function take(emp: KekaEmployee, role: PilotRole): Promise<RunEntry> {
    const info: EventInfo = { eventType: IMPORT_EVENT, hrSystemId: emp.id };
    const done = (action: RunAction, findings: readonly MatchFinding[], changes: RunEntry['changes'] = [], flags: readonly string[] = [], writes = false): RunEntry => ({ emp, role, action, changes, flags, writes, findings });
    const held = async (flag: string, summary: string, findings: readonly MatchFinding[] = []): Promise<RunEntry> => {
      if (apply && state.logged.get(emp.id) !== flagKey([flag])) await record(ctx, info, 'needs_review', summary, { reason: flag });
      return done('review', findings, [], [flag]);
    };

    const match = matchKekaPerson(
      emp,
      { byKekaId: byHr.get(emp.id) ?? null, byEmail: emp.email === null ? null : (byEmail.get(emp.email) ?? null), byCode: emp.employeeNumber === null ? null : (byCode.get(emp.employeeNumber) ?? null) },
      domains,
      personaSignInOn(ctx.env),
    );
    if (match.action === 'held') return held(match.reason, heldSummary(match.reason), match.findings);
    const person = match.action === 'create' ? null : match.person;
    if (person?.status === 'exited') return held('rehire', 'Deactivated here but working in Keka again (a rehire?). Reactivate them by hand if so.', match.findings);

    const { manager, loop } = managerFor(emp, role);
    if (match.action === 'create') {
      const { email, displayName } = emp;
      if (email === null || displayName === null) return held('missing_email_or_name', 'Keka has no work address or name for this person yet.');
      // Said by the preview too, so it does not promise a person the import will refuse.
      if (!onCompanyDomain(email, domains)) return held('email_domain_not_allowed', refusedSummary('email_domain_not_allowed'), [{ kind: 'email_domain_not_allowed', personId: null }]);
      const dept = pilotDepartment(state.departments, emp);
      const departmentId = dept.kind === 'found' ? dept.id : null;
      const managerId = manager === null || manager === 'unmatched' ? null : manager.id;
      const flags = [
        ...match.findings.map((f) => f.kind),
        ...(dept.kind === 'unreadable' ? ['department_unreadable'] : []),
        ...(manager === 'unmatched' ? ['manager_unmatched'] : []),
        ...(loop ? ['manager_cycle'] : []),
      ];
      let id = `new:${emp.id}`;
      if (apply) {
        const made = await provisionFromKeka(ctx, { ...emp, email, displayName }, info, { departmentId, managerId, flags });
        if (!made.ok) return held(made.refusal, refusedSummary(made.refusal));
        id = made.personId;
      }
      remember({ id, hr_system_id: emp.id, work_email: email, employee_number: match.companyCode, status: 'active', suspended: 0, display_name: displayName, department_id: departmentId });
      if (managerId !== null) managerOf.set(id, managerId);
      const changes: RunEntry['changes'] = [...(departmentId === null ? [] : ['department' as const]), ...(managerId === null ? [] : ['manager' as const])];
      const findings = match.findings.map((f) => ({ ...f, personId: apply ? id : null }));
      return done(flags.length > 0 ? 'review' : 'create', findings, changes, flags, true);
    }

    const at = match.person;
    const planned = await planUpdate(ctx, emp, at, {
      match,
      departments: state.departments,
      overrides: state.overrides.get(at.id) ?? new Map(),
      holdsWork: state.holdsWork.has(at.id),
      currentManager: managerOf.get(at.id) ?? null,
      manager,
      wouldCycle: (managerId) => wouldLoop(at.id, managerId),
    });
    const plan = loop ? { ...planned, status: 'needs_review' as const, flags: [...planned.flags, 'manager_cycle'], summary: 'Needs a look: manager_cycle.' } : planned;
    // Written when something changes, or needs a look that the log does not already say: a second run adds nothing.
    const news = plan.flags.length > 0 && state.logged.get(emp.id) !== flagKey(plan.flags);
    if (apply && (plan.changes.length > 0 || news)) await writeUpdate(ctx, info, at.id, plan);
    const changes = plan.applied.filter((c): c is 'department' | 'manager' | 'companyCode' => c === 'department' || c === 'manager' || c === 'companyCode');
    const newDepartment = changes.includes('department') ? pilotDepartment(state.departments, emp) : null;
    remember({ ...at, hr_system_id: emp.id, employee_number: match.fillCode ?? at.employee_number, department_id: newDepartment?.kind === 'found' ? newDepartment.id : at.department_id });
    if (changes.includes('manager') && manager !== null && manager !== 'unmatched') managerOf.set(at.id, manager.id);
    const flags = [...plan.flags, ...plan.skipped.map((field) => `override_${field}`)];
    // Filling the company code is part of linking by address (rule 2), so it still reads as a link; a department or manager change
    // with it reads as an update. Not `plan.changes`: storing Keka's value beside a field set by hand is not an update.
    const linkOnly = plan.applied.includes('link') && changes.every((c) => c === 'companyCode');
    return done(flags.length > 0 ? 'review' : linkOnly ? 'link' : changes.length > 0 ? 'update' : 'unchanged', match.findings, changes, flags, plan.applied.length > 0);
  }

  /** Keeps the open mismatches of one person as this run found them. Written only when they differ. */
  async function keep(entry: RunEntry): Promise<void> {
    const stmts = mismatchStmts(ctx, entry.emp, entry.findings, state.mismatches.get(entry.emp.id) ?? []);
    if (stmts.length > 0) await wsWrite(ctx, stmts);
  }

  for (const { emp, role } of people.values()) {
    if (apply && ctx.budget.left().queries < QUERIES_PER_PERSON) return { entries, stopped: true };
    try {
      const entry = await take(emp, role);
      entries.push(entry);
      if (apply) await keep(entry);
    } catch (e) {
      if (!apply) throw e;
      // One person's failed write must not stop the rest; it is on the log, and the next run tries again.
      log.warn('keka.import_person_failed', { code: isAppError(e) ? e.code.toLowerCase() : 'error', reason: isAppError(e) ? e.reason : undefined });
      await record(ctx, { eventType: IMPORT_EVENT, hrSystemId: emp.id }, 'failed', 'This person could not be imported; run the import again.', {});
      entries.push({ emp, role, action: 'failed', changes: [], flags: ['failed'], writes: false, findings: [] });
    }
    taken.add(emp.id);
  }
  return { entries, stopped: false };
}

/** An entry as the reports list it. */
export function syncItem(e: RunEntry): PilotKekaSyncItem {
  return {
    hrSystemId: e.emp.id.slice(0, 100),
    displayName: (e.emp.displayName ?? '').slice(0, 200),
    action: e.action === 'failed' ? 'review' : e.action,
    changes: e.changes,
    flags: e.flags.slice(0, 10),
    writes: e.writes,
  };
}

/**
 * After a run that covered everyone: the mismatches of Keka people it no longer brings in are cleared. Never after a partial
 * run, which would clear what it did not look at.
 */
export async function clearUncovered(ctx: WsContext, people: ReadonlyMap<string, PilotPerson>, state: RunState): Promise<void> {
  const stale = [...state.mismatches.values()].flat().filter((row) => !people.has(row.hr_system_id));
  if (stale.length > 0) await wsWrite(ctx, stale.map((row) => clearMismatchStmt(ctx, row.hr_system_id, row.kind)));
}
