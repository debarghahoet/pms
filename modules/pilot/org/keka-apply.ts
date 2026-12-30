// Applying one Keka employee to the workspace (D10 pilot exception; D-P5 overrides respected). The webhook tells us only
// WHO and roughly WHAT happened; the caller has fetched the person's CURRENT state from Keka, so this function applies a
// state, not an event, and applying the same state twice changes nothing (Keka retries, and so may we).
//
// The rules:
// - New people are made through `provisionPerson`, so they can sign in (a Google address in ALLOWED_HD) like anyone added by an admin.
//   Their invitation row is written with no mailer: nothing is emailed.
// - Only the pilot's people are brought in (keka-membership.ts): someone not here by Keka id who is not a member changes nothing,
//   and neither does an exit event for them. A relieved person found by work address alone is still deactivated.
// - Which person a Keka employee is, and what differs, is decided by keka-match.ts (Keka id, then company work email, then
//   company code). A held or flagged mismatch is kept for HR admins (keka-mismatch.ts) and changes nothing about what the
//   person can do; someone held is not deactivated either.
// - A manager above a member, to the top, is one of the pilot's people too: their events are applied.
// - Departments are matched by Keka id only, never by name. Department and manager follow Keka unless an admin overrode that field (`pilot_org_override`): then the change is
//   skipped and Keka's value is kept beside the override for the admin to see. Two of the pilot's departments at once,
//   a member's manager we don't have, a move that would make a cycle, a department move that would strand a pod or position:
//   `needs_review`, nothing guessed, nothing created.
// - A relieved person is deactivated by the core path (`deactivate`), with its last-admin guard and slash-and-reparent:
//   reports move up. The last admin's exit goes to `needs_review`.
// - Every event is recorded in `pilot_keka_event`, written in the SAME batch as its change (an exit is the exception:
//   `deactivate` is its own batch, then the event row and audit follow in a second one, and a retry finds the person already
//   deactivated), with one `pilot.keka.ingest` audit per person (the actor is the system).
//
// WHO ACTS. The system has no person row, but two core writes need one: `provisionPerson` records who requested the joiner
// (`team_change.requested_by_person_id`) and `deactivate` writes the change-log line (`ws_activity.actor_person_id`); both
// are NOT NULL references to `person`. So those two run with the earliest in-force `hr_admin` (other than the person being
// deactivated) as the nominal requester. The AUDIT actor stays the system (`personRef: null`); only the history line on the
// person's page names that admin. Without another admin there is no one to act for the system: `needs_review`.
import { isPersonaCode, normalEmail, provisionPerson, type ProvisionPersonInput } from '@pms/access';
import type { PilotKekaEventKind, PilotKekaEventStatus, PilotKekaMismatchKind, PilotOverrideField } from '@pms/contracts/api';
import { AppError, isAppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { allowedDomains, audit, deactivate, invitationStmt, noLoopGuard, prepare, type Stmt, stillActiveGuard, wsAll, wsFirst, wsRead, wsWrite, type WsContext, type WsGuard } from '@pms/workspace';
import { managerUpdateStmts, unitAssignStmts } from './assign.ts';
import type { DepartmentRow, KekaEmployee } from './keka-employee.ts';
import { personaSignInOn } from './keka-client.ts';
import { matchKekaPerson, type Match, type MatchFinding, onCompanyDomain } from './keka-match.ts';
import { pilotDepartment, pilotMembership, scopeIds } from './keka-membership.ts';
import { type MismatchRow, mismatchRowsStmt, mismatchStmts } from './keka-mismatch.ts';

export interface EventInfo {
  readonly eventType: string;
  /** Keka's employee id. */
  readonly hrSystemId: string;
  /** Set when an admin re-processed an earlier event row: the row's id, kept in the new row's details. */
  readonly replayOf?: string | undefined;
  /** What we made of `eventType` (`added`, `updated`, `exited`), kept in the row's details as `kind`; absent when unmapped. */
  readonly kind?: PilotKekaEventKind | undefined;
}

export interface Outcome {
  readonly status: PilotKekaEventStatus;
  readonly summary: string;
}

export interface PersonRow {
  readonly id: string;
  readonly status: string;
  readonly suspended: number;
  readonly hr_system_id: string | null;
  readonly work_email: string;
  readonly employee_number: string | null;
  readonly department_id: string | null;
}

type Details = Record<string, unknown>;

/** The event's own row. There is no Keka event id, so every delivery gets a fresh one: nothing is ever "a duplicate". */
export function eventStmt(ctx: WsContext, info: EventInfo, status: PilotKekaEventStatus, summary: string, details: Details): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO pilot_keka_event (id, event_id, event_type, hr_system_id, status, summary, details_json, received_at, processed_at)
     VALUES (:id, :eid, :etype, :hid, :status, :summary, :details, :now, :now)`,
    {
      id: uuid(),
      eid: `keka:${uuid()}`,
      etype: info.eventType.slice(0, 80),
      hid: info.hrSystemId.slice(0, 100),
      status,
      summary: summary.slice(0, 300),
      details: JSON.stringify({ ...details, ...(info.kind === undefined ? {} : { kind: info.kind }), ...(info.replayOf === undefined ? {} : { replayOf: info.replayOf }) }),
      now: ctx.now,
    },
  );
}

function ingestAudit(ctx: WsContext, personId: string, fields: readonly string[]): Stmt[] {
  return audit(ctx, { action: 'pilot.keka.ingest', resource: 'person', ids: [personId], subjectPersonId: personId, fields });
}

/** Records an event that changed nothing (or whose change the caller adds as `changes`), and returns its outcome. */
export async function record(
  ctx: WsContext,
  info: EventInfo,
  status: PilotKekaEventStatus,
  summary: string,
  details: Details = {},
  subject?: { readonly personId: string; readonly fields: readonly string[]; readonly changes?: readonly Stmt[]; readonly guards?: readonly WsGuard[] },
): Promise<Outcome> {
  const changes = [...(subject?.changes ?? []), eventStmt(ctx, info, status, summary, details)];
  await wsWrite(ctx, changes, {
    ...(subject === undefined || subject.fields.length === 0 ? {} : { audit: ingestAudit(ctx, subject.personId, subject.fields) }),
    ...(subject?.guards === undefined || subject.guards.length === 0 ? {} : { guards: subject.guards }),
  });
  return { status, summary };
}

// ---------------------------------------------------------------------------------------------------------------
// Lookups

const PERSON_COLS = 'id, status, suspended, hr_system_id, work_email, employee_number, department_id';

/** The three candidates keka-match.ts decides between. */
async function findPerson(ctx: WsContext, emp: KekaEmployee): Promise<Match<PersonRow>> {
  const [byId, byEmail, byCode] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT ${PERSON_COLS} FROM person WHERE hr_system_id = :h`, { h: emp.id }),
    prepare(ctx.db, `SELECT ${PERSON_COLS} FROM person WHERE work_email = :e`, { e: emp.email === null ? null : normalEmail(emp.email) }),
    prepare(ctx.db, `SELECT ${PERSON_COLS} FROM person WHERE employee_number = :c`, { c: emp.employeeNumber }),
  ]);
  const one = (rows: readonly Record<string, unknown>[] | undefined): PersonRow | null => (rows?.[0] ?? null) as PersonRow | null;
  return matchKekaPerson(emp, { byKekaId: one(byId), byEmail: one(byEmail), byCode: one(byCode) }, allowedDomains(ctx.env), personaSignInOn(ctx.env));
}

/** The log's line for someone held. It names no one and carries no code or address. */
export function heldSummary(reason: 'email_linked_elsewhere' | 'email_matches_code_differs' | 'code_matches_email_differs'): string {
  if (reason === 'email_linked_elsewhere') return 'This work address already belongs to a person linked to a different Keka id.';
  if (reason === 'email_matches_code_differs') return 'The work address matches a person here with a different company code: nothing was linked.';
  return "A person here has this company code and a different work address: nothing was linked or added.";
}

/** Keeps the open mismatches of this Keka employee as found now; an empty `found` clears them. */
async function keepMismatches(ctx: WsContext, emp: KekaEmployee, found: readonly MatchFinding[]): Promise<void> {
  const [stored] = await wsRead(ctx, [mismatchRowsStmt(ctx, emp.id)]);
  const stmts = mismatchStmts(ctx, emp, found, (stored ?? []) as unknown as MismatchRow[]);
  if (stmts.length > 0) await wsWrite(ctx, stmts);
}

/** Whether anyone reports to them today: a manager above the teams is here for that. */
async function hasReports(ctx: WsContext, personId: string): Promise<boolean> {
  const hit = await wsFirst(
    ctx,
    `SELECT 1 AS hit FROM reporting_line WHERE manager_person_id = :p AND kind = 'primary' AND voided_at IS NULL
        AND valid_from <= :today AND (valid_to IS NULL OR valid_to > :today) LIMIT 1`,
    { p: personId, today: ctx.today },
  );
  return hit !== null;
}

/** The earliest in-force hr_admin who is not `excluding`: who acts for the system where a core write needs a person. */
async function nominalAdmin(ctx: WsContext, excluding: string | null): Promise<string | null> {
  const row = await wsFirst<{ id: string }>(
    ctx,
    `SELECT g.person_id AS id FROM role_grant g JOIN person a ON a.id = g.person_id
      WHERE g.role = 'hr_admin' AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today)
        AND (:ex IS NULL OR g.person_id <> :ex) AND a.status IN ('active','on_notice') AND a.suspended = 0
        AND a.joined_on IS NOT NULL AND a.joined_on <= :today
      ORDER BY g.created_at, g.id LIMIT 1`,
    { today: ctx.today, ex: excluding },
  );
  return row?.id ?? null;
}

const systemAs = (ctx: WsContext, adminId: string): WsContext => ({ ...ctx, actor: { personId: adminId, isAdmin: true, personRef: null } });

async function departments(ctx: WsContext): Promise<DepartmentRow[]> {
  return wsAll<DepartmentRow>(ctx, `SELECT id, name, hr_system_id FROM org_unit WHERE kind = 'department' AND archived = 0`);
}

/** The manager Keka names, as one of ours: someone with that Keka id who has not left and is not suspended. */
async function managerFor(ctx: WsContext, emp: KekaEmployee): Promise<{ id: string } | 'unmatched' | null> {
  if (emp.reportsToId === null) return null;
  const row = await wsFirst<{ id: string }>(ctx, `SELECT id FROM person WHERE hr_system_id = :h AND status IN ('active','on_notice','pre_joining') AND suspended = 0`, {
    h: emp.reportsToId,
  });
  return row ?? 'unmatched';
}

/** Keka's current value beside an override, or NULL when Keka agrees with it or has no usable value ("Reset to Keka" applies this, so it must never be stale). */
function kekaValueStmt(ctx: WsContext, personId: string, field: PilotOverrideField, value: string | null): Stmt {
  return prepare(ctx.db, `UPDATE pilot_org_override SET keka_value = :val, updated_at = :now, version = version + 1 WHERE person_id = :p AND field = :field`, {
    p: personId,
    field,
    val: value === null ? null : value.slice(0, 200),
    now: ctx.now,
  });
}

const stale = (reason: string): AppError => new AppError('CONFLICT_STALE', { reason });

/**
 * The write's own check, in its transaction, that nobody pinned these fields since they were read: an admin's change
 * (which stamps the override) between Keka's read and Keka's write must win, so Keka's write fails and is retried.
 */
function noOverrideGuard(tag: string, personId: string, fields: readonly PilotOverrideField[]): WsGuard {
  const names = fields.map((_, i) => `:g${tag}F${i}`).join(', ');
  return {
    ok: `NOT EXISTS (SELECT 1 FROM pilot_org_override WHERE person_id = :g${tag}P AND field IN (${names}))`,
    params: { [`g${tag}P`]: personId, ...Object.fromEntries(fields.map((f, i) => [`g${tag}F${i}`, f])) },
    error: () => stale('override_set'),
  };
}

/** A department move strands a pod, a position or a headship: none may be open when the write runs. */
function noStrandedWorkGuard(personId: string, departmentId: string | null): WsGuard {
  return {
    ok: `NOT EXISTS (SELECT 1 FROM person_org_unit WHERE person_id = :gMvP AND kind = 'pod' AND valid_to IS NULL)
         AND NOT EXISTS (SELECT 1 FROM pilot_position_assignment WHERE person_id = :gMvP)
         AND NOT EXISTS (SELECT 1 FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id WHERE h.head_person_id = :gMvP AND h.valid_to IS NULL AND u.kind = 'department')
         AND EXISTS (SELECT 1 FROM person WHERE id = :gMvP AND department_id IS :gMvD)`,
    params: { gMvP: personId, gMvD: departmentId },
    error: () => stale('department_move_blocked'),
  };
}

// ---------------------------------------------------------------------------------------------------------------

/** Applies Keka's current state for one employee and records the event. Whatever it throws, the caller records `failed`. */
export async function applyKekaEmployee(ctx: WsContext, kind: PilotKekaEventKind, emp: KekaEmployee, info: EventInfo): Promise<Outcome> {
  const match = await findPerson(ctx, emp);
  const person = match.action === 'create' ? null : match.person;
  const subject = person === null ? undefined : person.id;

  let depts: DepartmentRow[] = [];
  let member = false;
  // Someone who is not a member but has people reporting to them here is a manager above the teams.
  let above = false;
  const outside = (): Promise<Outcome> => record(ctx, info, 'applied', "Outside the pilot's departments: nothing changed.", { outOfScope: true });
  if (!emp.relieved) {
    depts = await departments(ctx);
    member = pilotMembership(emp, scopeIds(depts), ctx.today).member;
    above = !member && person !== null && (await hasReports(ctx, person.id));
    // Not here by Keka id: only a member's or an upper manager's joining or change is brought in. Their exit event changes nothing,
    // and would otherwise queue a line for every notice served anywhere in the company.
    if (match.action !== 'linked' && (kind === 'exited' || !(member || above))) return outside();
  }
  if (match.action === 'held') {
    await keepMismatches(ctx, emp, match.findings);
    return record(ctx, info, 'needs_review', heldSummary(match.reason), { reason: match.reason });
  }
  if (emp.relieved) {
    await keepMismatches(ctx, emp, []);
    // Someone here by work address only, with no Keka id yet, is still deactivated: they are here, and leaving them in is the worse mistake.
    if (person === null) return outside();
    if (person.status === 'exited') return record(ctx, info, 'applied', 'Already deactivated.');
    if (kind !== 'exited') {
      return record(ctx, info, 'needs_review', 'Keka shows this person as relieved, but the event was not an exit.', { reason: 'exit_event_mismatch', personId: subject });
    }
    return exitPerson(ctx, info, person);
  }
  if (kind === 'exited') {
    return record(ctx, info, 'needs_review', 'An exit event, but Keka still shows this person as working.', { reason: 'exit_not_confirmed', personId: subject });
  }
  if (match.action === 'create') return createPerson(ctx, emp, info, depts, match.findings);
  if (match.person.status === 'exited') {
    await keepMismatches(ctx, emp, match.findings);
    return record(ctx, info, 'needs_review', 'Deactivated here but working in Keka again (a rehire?). Reactivate them by hand if so.', { reason: 'rehire', personId: subject });
  }
  const outcome = await updatePerson(ctx, emp, info, match, depts, member || above);
  await keepMismatches(ctx, emp, match.findings);
  return outcome;
}

export interface NewFromKeka {
  readonly departmentId: string | null;
  readonly managerId: string | null;
  readonly flags: readonly string[];
}

export type CreatedFromKeka =
  | { readonly ok: true; readonly personId: string; readonly status: PilotKekaEventStatus; readonly summary: string }
  | { readonly ok: false; readonly refusal: string };

/** The line an admin reads when `provisionPerson` refuses someone. */
export const refusedSummary = (refusal: string): string => `Not created: ${refusal.replace(/_/g, ' ')}.`;

/**
 * Makes one Keka employee a person, in one batch with their Keka id, their invitation row (no mailer: no email is sent),
 * the event and the audit. `ctx.actor` is who it is recorded as requested by. The caller has checked there is an address
 * and a name. A refusal writes nothing.
 */
export async function provisionFromKeka(ctx: WsContext, emp: KekaEmployee & { readonly email: string; readonly displayName: string }, info: EventInfo, at: NewFromKeka): Promise<CreatedFromKeka> {
  const { departmentId, managerId, flags } = at;
  const input: ProvisionPersonInput = {
    workEmail: emp.email,
    displayName: emp.displayName,
    employmentType: emp.workerType === 2 ? 'intern' : 'employee',
    allowedDomains: allowedDomains(ctx.env),
    ...(emp.designation === null ? {} : { designation: emp.designation }),
    ...(emp.joinedOn === null ? {} : { joinedOn: emp.joinedOn }),
    ...(emp.employeeNumber === null ? {} : { companyCode: emp.employeeNumber }),
    ...(departmentId === null ? {} : { departmentId }),
    ...(managerId === null ? {} : { managerPersonId: managerId }),
  };
  const fields = ['workEmail', 'displayName', ...(emp.designation === null ? [] : ['designation']), ...(emp.employeeNumber === null ? [] : ['companyCode']), ...(departmentId === null ? [] : ['department']), ...(managerId === null ? [] : ['manager'])];
  const status: PilotKekaEventStatus = flags.length > 0 ? 'needs_review' : 'applied';
  const summary = flags.length > 0 ? `Created from Keka; needs a look: ${flags.join(', ')}.` : 'Created from Keka.';
  const made = await provisionPerson(ctx.db, input, ctx, ({ personId }) => ({
    changes: [
      prepare(ctx.db, `UPDATE person SET hr_system_id = :h, updated_at = :now, version = version + 1 WHERE id = :id`, { h: emp.id, now: ctx.now, id: personId }),
      invitationStmt(ctx, personId, normalEmail(emp.email), { sendState: 'not_configured', sentAt: null }),
      eventStmt(ctx, info, status, summary, { created: true, flags }),
    ],
    audit: ingestAudit(ctx, personId, fields),
  }));
  return made.ok ? { ok: true, personId: made.personId, status, summary } : { ok: false, refusal: made.refusal };
}

async function createPerson(ctx: WsContext, emp: KekaEmployee, info: EventInfo, depts: readonly DepartmentRow[], findings: readonly MatchFinding[]): Promise<Outcome> {
  const { email, displayName } = emp;
  if (email === null || displayName === null) {
    return record(ctx, info, 'needs_review', 'Keka has no work address or name for this person yet.', { reason: 'missing_email_or_name' });
  }
  if (!onCompanyDomain(email, allowedDomains(ctx.env))) await keepMismatches(ctx, emp, [{ kind: 'email_domain_not_allowed', personId: null }]);
  const manager = await managerFor(ctx, emp);
  const flags: string[] = findings.map((f) => f.kind);
  const dept = pilotDepartment(depts, emp);
  if (dept.kind === 'unreadable') flags.push('department_unreadable');
  if (manager === 'unmatched') flags.push('manager_unmatched');
  const adminId = await nominalAdmin(ctx, null);
  if (adminId === null) return record(ctx, info, 'needs_review', 'No admin exists to act for the system, so no one was created.', { reason: 'no_admin' });

  const made = await provisionFromKeka(systemAs(ctx, adminId), { ...emp, email, displayName }, info, {
    departmentId: dept.kind === 'found' ? dept.id : null,
    managerId: manager === null || manager === 'unmatched' ? null : manager.id,
    flags,
  });
  if (!made.ok) return record(ctx, info, 'needs_review', refusedSummary(made.refusal), { reason: made.refusal });
  await keepMismatches(ctx, emp, findings.map((f) => ({ ...f, personId: made.personId })));
  return { status: made.status, summary: made.summary };
}

/** What an update is judged against: read once per event by the webhook, and once per run by the import and preview. */
export interface UpdateFacts {
  /** How this person was matched: the company code to give them, and what differs. */
  readonly match: { readonly fillCode: string | null; readonly findings: readonly { readonly kind: PilotKekaMismatchKind }[] };
  readonly departments: readonly DepartmentRow[];
  /** The person's overrides: field to the Keka value stored beside it. */
  readonly overrides: ReadonlyMap<string, string | null>;
  /** They have a pod, a position or head a department. */
  readonly holdsWork: boolean;
  readonly currentManager: string | null;
  /** Keka's manager as one of ours, `unmatched` when they should be here and are not, or null for no information. */
  readonly manager: { readonly id: string } | 'unmatched' | null;
  readonly wouldCycle: (managerId: string) => boolean | Promise<boolean>;
}

export interface UpdatePlan {
  readonly changes: readonly Stmt[];
  readonly guards: readonly WsGuard[];
  readonly applied: readonly string[];
  readonly skipped: readonly string[];
  readonly flags: readonly string[];
  readonly status: PilotKekaEventStatus;
  readonly summary: string;
  /** The fields the audit line names. */
  readonly audited: readonly string[];
}

/** What Keka's current state changes on a person who exists. It writes nothing. */
export async function planUpdate(ctx: WsContext, emp: KekaEmployee, person: PersonRow, facts: UpdateFacts): Promise<UpdatePlan> {
  const { overrides, currentManager, departments: deptRows } = facts;
  // A department move would strand a pod, a position, or the headship of the department the person leaves.
  const blocksDepartmentMove = facts.holdsWork || overrides.has('pod') || overrides.has('position');

  const changes: Stmt[] = [];
  const applied: string[] = [];
  const skipped: string[] = [];
  const flags: string[] = facts.match.findings.map((f) => f.kind);

  if (person.hr_system_id === null) {
    changes.push(prepare(ctx.db, `UPDATE person SET hr_system_id = :h, updated_at = :now, version = version + 1 WHERE id = :id AND hr_system_id IS NULL`, { h: emp.id, now: ctx.now, id: person.id }));
    applied.push('link');
  }

  if (facts.match.fillCode !== null && !isPersonaCode(facts.match.fillCode)) {
    // Only into an empty code, and only while nobody has it: one an admin typed since the read, here or on someone else, is left as it
    // is (the next check reports a code someone else holds).
    changes.push(
      prepare(
        ctx.db,
        `UPDATE person SET employee_number = :c, updated_at = :now, version = version + 1
          WHERE id = :id AND employee_number IS NULL AND NOT EXISTS (SELECT 1 FROM person WHERE employee_number = :c)`,
        { c: facts.match.fillCode, now: ctx.now, id: person.id },
      ),
    );
    applied.push('companyCode');
  }

  const guards: WsGuard[] = [];
  /** Keeps `keka_value` beside an override equal to what Keka says now, or NULL: written only when it differs from what is stored. */
  const keepKekaValue = (field: PilotOverrideField, value: string | null): void => {
    if ((overrides.get(field) ?? null) !== (value === null ? null : value.slice(0, 200))) changes.push(kekaValueStmt(ctx, person.id, field, value));
  };

  // Department. None of the pilot's in Keka's answer is no information, never "remove it".
  const dept = pilotDepartment(deptRows, emp);
  if (dept.kind === 'unreadable') flags.push('department_unreadable');
  const keka = dept.kind === 'found' ? dept.id : null;
  if (overrides.has('department')) {
    // The matched department's own name: it is what "Reset to Keka" resolves (by id, Keka id or name), whichever way it matched.
    // Cleared when Keka agrees with the admin's pin or says nothing usable, so a reset never applies a value Keka no longer has.
    const differs = keka !== null && keka !== person.department_id;
    keepKekaValue('department', differs ? (deptRows.find((r) => r.id === keka)?.name ?? null) : null);
    if (differs) skipped.push('department');
  } else if (keka !== null && keka !== person.department_id) {
    if (blocksDepartmentMove) {
      flags.push('department_move_blocked');
    } else {
      changes.push(
        prepare(ctx.db, `UPDATE person SET department_id = :d, updated_at = :now, version = version + 1 WHERE id = :p`, { d: keka, now: ctx.now, p: person.id }),
        ...unitAssignStmts(ctx, person.id, 'department', keka, 'load'),
      );
      guards.push(noOverrideGuard('Dept', person.id, ['department', 'pod', 'position']), noStrandedWorkGuard(person.id, person.department_id));
      applied.push('department');
    }
  }

  // Manager. Same: no `reportsTo` in Keka's answer changes nothing.
  const { manager } = facts;
  if (manager === 'unmatched') flags.push('manager_unmatched');
  const kekaManager = manager === null || manager === 'unmatched' ? null : manager.id;
  if (overrides.has('manager')) {
    const differs = kekaManager !== null && kekaManager !== currentManager;
    keepKekaValue('manager', differs ? emp.reportsToId : null);
    if (differs) skipped.push('manager');
  } else if (kekaManager !== null && kekaManager !== currentManager) {
    if (await facts.wouldCycle(kekaManager)) {
      flags.push('manager_cycle');
    } else {
      changes.push(...managerUpdateStmts(ctx, person.id, kekaManager));
      // In the write's own transaction: no pin since the read, the manager still here, and no loop made by a write that ran meanwhile.
      guards.push(noOverrideGuard('Mgr', person.id, ['manager']), stillActiveGuard('Keka', kekaManager), noLoopGuard(ctx, 'Keka', kekaManager, [person.id]));
      applied.push('manager');
    }
  }

  // Filling an empty company code says nothing about the fields set by hand, so it does not hide that one was kept.
  const moved = applied.some((a) => a !== 'companyCode');
  const status: PilotKekaEventStatus = flags.length > 0 ? 'needs_review' : moved || skipped.length === 0 ? 'applied' : 'skipped_override';
  const parts = [applied.length > 0 ? `applied ${applied.join(', ')}` : null, skipped.length > 0 ? `kept your override of ${skipped.join(', ')}` : null, flags.length > 0 ? `needs a look: ${flags.join(', ')}` : null].filter(
    (p) => p !== null,
  );
  const summary = parts.length === 0 ? 'Already up to date.' : `${parts.join('; ')}.`.replace(/^./, (c) => c.toUpperCase());
  const fields = [...applied.filter((f) => f !== 'link'), ...skipped];
  const audited = fields.length > 0 ? fields : applied.includes('link') ? ['link'] : [];
  return { changes, guards, applied, skipped, flags, status, summary, audited };
}

/** Writes an update plan and its event, audit and guards, in one batch. */
export async function writeUpdate(ctx: WsContext, info: EventInfo, personId: string, plan: UpdatePlan): Promise<Outcome> {
  return record(ctx, info, plan.status, plan.summary, { applied: plan.applied, skippedOverrides: plan.skipped, flags: plan.flags }, { personId, fields: plan.audited, changes: plan.changes, guards: plan.guards });
}

async function updatePerson(ctx: WsContext, emp: KekaEmployee, info: EventInfo, match: Extract<Match<PersonRow>, { action: 'linked' | 'link' }>, depts: readonly DepartmentRow[], inLine: boolean): Promise<Outcome> {
  const { person } = match;
  const [overrideRows, podRows, positionRows, lineRows, headRows] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT field, keka_value FROM pilot_org_override WHERE person_id = :p`, { p: person.id }),
    prepare(ctx.db, `SELECT 1 AS hit FROM person_org_unit WHERE person_id = :p AND kind = 'pod' AND valid_to IS NULL LIMIT 1`, { p: person.id }),
    prepare(ctx.db, `SELECT 1 AS hit FROM pilot_position_assignment WHERE person_id = :p LIMIT 1`, { p: person.id }),
    prepare(
      ctx.db,
      `SELECT manager_person_id FROM reporting_line WHERE person_id = :p AND kind = 'primary' AND voided_at IS NULL
          AND valid_from <= :today AND (valid_to IS NULL OR valid_to > :today) ORDER BY valid_from DESC LIMIT 1`,
      { p: person.id, today: ctx.today },
    ),
    prepare(
      ctx.db,
      `SELECT 1 AS hit FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id WHERE h.head_person_id = :p AND h.valid_to IS NULL AND u.kind = 'department' LIMIT 1`,
      { p: person.id },
    ),
  ]);
  const found = await managerFor(ctx, emp);
  const plan = await planUpdate(ctx, emp, person, {
    match,
    departments: depts,
    overrides: new Map((overrideRows ?? []).map((r) => [String(r.field), r.keka_value === null || r.keka_value === undefined ? null : String(r.keka_value)] as const)),
    holdsWork: (podRows?.length ?? 0) > 0 || (positionRows?.length ?? 0) > 0 || (headRows?.length ?? 0) > 0,
    currentManager: lineRows?.[0]?.manager_person_id === undefined ? null : String(lineRows[0].manager_person_id),
    // A member, or a manager above one, should have their manager here; someone who left the pilot's departments need not.
    manager: found === 'unmatched' && !inLine ? null : found,
    wouldCycle: (managerId) => wouldCycle(ctx, person.id, managerId),
  });
  return writeUpdate(ctx, info, person.id, plan);
}

/** Making `managerId` the manager of `personId` makes a cycle when `managerId` is already below them. */
async function wouldCycle(ctx: WsContext, personId: string, managerId: string): Promise<boolean> {
  if (personId === managerId) return true;
  const hit = await wsFirst(ctx, `SELECT 1 AS hit FROM org_ancestor WHERE ancestor_id = :p AND descendant_id = :m LIMIT 1`, { p: personId, m: managerId });
  return hit !== null;
}

async function exitPerson(ctx: WsContext, info: EventInfo, person: PersonRow): Promise<Outcome> {
  const adminId = await nominalAdmin(ctx, person.id);
  if (adminId === null) {
    return record(ctx, info, 'needs_review', 'No other admin exists, so this exit is held for a person (the last admin cannot be deactivated).', { reason: 'last_admin', personId: person.id });
  }
  try {
    // Keka is the pilot's alone, so its exit always slashes and reparents (D-P3) as API-399 does, whatever the context's env says
    await deactivate({ ...systemAs(ctx, adminId), env: { ...ctx.env, PRODUCT: 'pilot' } }, person.id);
  } catch (e) {
    const refusal = isAppError(e) ? e.details?.refusal : undefined;
    if (refusal === 'last_admin') {
      return record(ctx, info, 'needs_review', 'This person is the last admin, so the exit is held for a person to decide.', { reason: 'last_admin', personId: person.id });
    }
    if (refusal === 'person_deactivated') return record(ctx, info, 'applied', 'Already deactivated.');
    throw e;
  }
  return record(ctx, info, 'applied', 'Deactivated; their reports moved up.', { deactivated: true }, { personId: person.id, fields: ['status'] });
}
