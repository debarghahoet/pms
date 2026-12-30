// The people admin's writes on a person: add, edit (including the manager), grant or remove the admin role,
// deactivate and reactivate, and send an invitation again. Every one is for an admin only; every id and every state is
// read from the database, never taken from the body.
//
// Dates that begin "today" are the usual case on the day someone is added, and two of the tables refuse a row that ends
// the day it began (`valid_to` must be later than `valid_from`): a line or an assignment that began before today ends
// today; one that began today is voided (reporting_line) or removed (person_org_unit, org_unit_head), since a same-day
// change leaves nothing true to keep. The same goes for the manager's chain in `org_ancestor`, which sign-in and the
// policy's skip-level fact read: a change of manager rebuilds the moved subtree's rows in the same batch.
import { bootstrapAdmins, endSessionsStmt, isPersonaCode, normalEmail, provisionPerson, validEmail } from '@pms/access';
import type { WS_PEOPLE_ENDPOINTS, WsPeopleAdded, WsPeopleInvited, WsPeopleWritten } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addMs } from '@pms/platform/time';
import { activePerson, activity, audit, CHAIN_UP_SQL, CHANGED, isActivePerson, lineMade, notFound, prepare, type Stmt, wsFirst, wsRead, wsWrite, type WsContext, type WsGuard, type WsInput } from '../core/index.ts';
import { invitationReadStmt, invitationStmt, type Sent, sendInvitation, toInvitation } from './invitation.ts';
import type { MailSender } from './mail.ts';
import { adminRowStmt, factsOf, type PersonFacts, SIGNED_IN_JOINS, SIGNED_IN_SQL } from './read.ts';
import { clearAddressMismatchStmts, clearCodeMismatchStmts, isPilot, leaveDepartmentStmts, upsertOrgOverrideStmt, withdrawStaleSelfFeedbackStmts } from './overrides.ts';
import { allowedDomains, anotherAdminGuard, anotherAdminOk, guardedWrite, hasCompanyAddress, refusal, requireAdmin } from './rules.ts';
import { buildSlashPlan, type SlashPlan } from './slash.ts';

type AddBody = WsInput<(typeof WS_PEOPLE_ENDPOINTS)['API-305']>['body'];
type UpdateBody = WsInput<(typeof WS_PEOPLE_ENDPOINTS)['API-306']>['body'];

/** The person as the admin sees them, or NOT_FOUND: an admin can see everyone, so only a missing id is unknown. */
async function loadFacts(ctx: WsContext, id: string): Promise<PersonFacts> {
  const [rows] = await wsRead(ctx, [adminRowStmt(ctx, id)]);
  const row = rows?.[0];
  if (row === undefined) throw notFound('person_unknown');
  return factsOf(row);
}

/** `approval.expires_at` is NOT NULL; an approval decided at once never waits, so 14 days is only the column's value. */
const APPROVAL_LIFE_MS = 14 * 24 * 3600_000;

/** Why the admin role was granted here: the workspace has one approver, the admin who grants it. */
const GRANT_REASON = 'workspace_admin';

/**
 * Adds a person in ONE batch: the person's own rows and their `team.joiner` event, the invitation row, the change-log line
 * and the admin's `people.add`, `people.role` and `people.invite` events all commit together or not at all. The message is
 * sent after that, so nothing is sent for an add that did not happen; the invitation row is written first with the state
 * the message has until it is known to have gone (`not_configured` when no sender is set, otherwise `failed`: not yet
 * confirmed, which "Invite again" repairs), and one small UPDATE then records a message that went out. Whatever happens to
 * the message, the add stands.
 */
export async function addPerson(ctx: WsContext, body: AddBody, mailer: MailSender | null): Promise<WsPeopleAdded> {
  requireAdmin(ctx);
  if (body.managerId !== undefined && body.managerId !== null && !(await isActivePerson(ctx, body.managerId))) throw refusal('manager_not_found');
  const designation = body.designation === undefined || body.designation === '' ? null : body.designation;
  const email = normalEmail(body.workEmail);
  const fields = ['workEmail', 'displayName', ...(designation === null ? [] : ['designation']), ...(body.companyCode === undefined ? [] : ['companyCode']), ...(body.departmentId == null ? [] : ['department']), ...(body.managerId == null ? [] : ['manager'])];
  const unsent: Sent = { sendState: mailer === null || !hasCompanyAddress(ctx.env, email) ? 'not_configured' : 'failed', sentAt: null };
  const made = await provisionPerson(
    ctx.db,
    {
      workEmail: body.workEmail,
      displayName: body.displayName,
      designation,
      companyCode: body.companyCode ?? null,
      departmentId: body.departmentId ?? null,
      managerPersonId: body.managerId ?? null,
      employmentType: body.employmentType,
      ...(body.joinedOn === undefined ? {} : { joinedOn: body.joinedOn }),
      roles: body.isAdmin ? [{ role: 'hr_admin' }] : [],
      // The pilot keeps a person whose address is off the company domains: they cannot sign in until HR changes it.
      ...(isPilot(ctx) ? {} : { allowedDomains: allowedDomains(ctx.env) }),
    },
    ctx,
    ({ personId }) => ({
      changes: [
        invitationStmt(ctx, personId, email, unsent),
        activity(ctx, { entityKind: 'person', entityId: personId, action: 'added', summary: 'Was added to the workspace' }),
      ],
      audit: [
        ...audit(ctx, { action: 'people.add', resource: 'person', ids: [personId], subjectPersonId: personId, basis: 'admin', fields }),
        ...(body.isAdmin ? audit(ctx, { action: 'people.role', resource: 'role_grant', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: ['role'] }) : []),
        ...audit(ctx, { action: 'people.invite', resource: 'ws_invitation', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: ['sendState'] }),
      ],
      reads: [invitationReadStmt(ctx, personId)],
    }),
  );
  if (!made.ok) throw refusal(made.refusal);
  const stored = toInvitation(made.reads[0]?.[0]);
  if (!hasCompanyAddress(ctx.env, email)) return { personId: made.personId, invitation: stored, canSignIn: false };
  if (mailer === null) return { personId: made.personId, invitation: stored };

  // The person exists from here on. A failed send, even one that throws, is a state the table shows, and Resend tries again.
  const sent = await sendInvitation(ctx, mailer, email).catch((): Sent => ({ sendState: 'failed', sentAt: null }));
  if (sent.sendState !== 'sent') return { personId: made.personId, invitation: stored };
  try {
    const [read] = await wsWrite(
      ctx,
      [prepare(ctx.db, `UPDATE ws_invitation SET send_state = 'sent', last_sent_at = :at WHERE person_id = :p`, { at: ctx.now, p: made.personId })],
      { reads: [invitationReadStmt(ctx, made.personId)] },
    );
    return { personId: made.personId, invitation: toInvitation(read?.[0]) };
  } catch {
    // The message went out but its state could not be recorded: the row keeps saying it is not confirmed, which "Invite
    // again" repairs. The add, its history and its events are already committed.
    return { personId: made.personId, invitation: stored };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Edit

/** SQL for a manager change: end the old primary line, open the new, and rebuild the moved subtree's chain. */
export function managerStmts(ctx: WsContext, personId: string, managerId: string | null): Stmt[] {
  const p = { p: personId };
  const stmts: Stmt[] = [
    // A line that began before today ends today; one in force that began today (or is yet to begin) is voided.
    prepare(
      ctx.db,
      `UPDATE reporting_line SET valid_to = :today WHERE person_id = :p AND kind = 'primary' AND voided_at IS NULL
          AND valid_from < :today AND (valid_to IS NULL OR valid_to > :today)`,
      { ...p, today: ctx.today },
    ),
    prepare(ctx.db, `UPDATE reporting_line SET voided_at = :now WHERE person_id = :p AND kind = 'primary' AND voided_at IS NULL AND valid_from >= :today`, {
      ...p,
      now: ctx.now,
      today: ctx.today,
    }),
  ];
  if (managerId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
         VALUES (:id, :p, :m, 'primary', :today, NULL, 'succession', :now)`,
        { id: uuid(), ...p, m: managerId, today: ctx.today, now: ctx.now },
      ),
    );
  }
  // an open self-feedback request from anyone but the new manager would block the new manager's own ask
  stmts.push(...withdrawStaleSelfFeedbackStmts(ctx, [personId], managerId));
  stmts.push(
    prepare(ctx.db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:p, :p, 0)', p),
    // The person and everyone below them leave their old ancestors...
    prepare(
      ctx.db,
      `DELETE FROM org_ancestor WHERE descendant_id IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p)
          AND ancestor_id NOT IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p)`,
      p,
    ),
  );
  if (managerId !== null) {
    stmts.push(
      prepare(ctx.db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:m, :m, 0)', { m: managerId }),
      // ...and take the new manager's chain, each depth one more than the manager's, plus how far down they sit.
      prepare(
        ctx.db,
        `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth)
         SELECT sup.ancestor_id, sub.descendant_id, sup.depth + 1 + sub.depth
           FROM org_ancestor sup JOIN org_ancestor sub ON sub.ancestor_id = :p WHERE sup.descendant_id = :m`,
        { ...p, m: managerId },
      ),
    );
  }
  return stmts;
}

/** SQL for a department change: the old assignment ends (or goes, if it began today) and the new one begins today. */
function departmentStmts(ctx: WsContext, personId: string, departmentId: string | null): Stmt[] {
  const p = { p: personId };
  const stmts: Stmt[] = [
    prepare(ctx.db, `UPDATE person_org_unit SET valid_to = :today WHERE person_id = :p AND kind = 'department' AND valid_to IS NULL AND valid_from < :today`, {
      ...p,
      today: ctx.today,
    }),
    prepare(ctx.db, `DELETE FROM person_org_unit WHERE person_id = :p AND kind = 'department' AND valid_to IS NULL AND valid_from >= :today`, { ...p, today: ctx.today }),
  ];
  if (departmentId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, set_by_person_id, created_at)
         VALUES (:id, :p, :d, 'department', :today, NULL, 'hr', :by, :now)`,
        { id: uuid(), ...p, d: departmentId, today: ctx.today, by: ctx.actor.personId, now: ctx.now },
      ),
    );
  }
  return stmts;
}

export async function updatePerson(ctx: WsContext, id: string, body: UpdateBody): Promise<WsPeopleWritten> {
  requireAdmin(ctx);
  const current = await loadFacts(ctx, id);
  if (current.status === 'exited') throw refusal('person_deactivated');

  // The manager, by id or by address.
  const managerField = body.managerEmail === undefined ? 'managerId' : 'managerEmail';
  let managerId: string | null | undefined = body.managerId;
  if (body.managerEmail !== undefined) {
    const found = await wsFirst<{ id: string }>(ctx, 'SELECT id FROM person WHERE work_email = :email', { email: normalEmail(body.managerEmail) });
    if (found === null) throw refusal('manager_not_found', { field: managerField });
    managerId = found.id;
  }
  const managerChanged = managerId !== undefined && managerId !== (current.row.manager?.id ?? null);
  const guards: WsGuard[] = [];
  if (managerChanged && managerId !== null && managerId !== undefined) {
    if (managerId === id) throw refusal('manager_self', { field: managerField });
    // The new manager is a person who has not left, and nobody reports to someone who reports to them: both are the write's
    // own guards, tested in its transaction (two admins moving two people under each other at the same moment must not make a loop).
    guards.push(
      {
        ok: `EXISTS (SELECT 1 FROM person p WHERE p.id = :gManager AND ${activePerson('p')})`,
        params: { gManager: managerId },
        error: () => refusal('manager_not_found', { field: managerField }),
      },
      {
        ok: `NOT EXISTS (SELECT 1 FROM (${CHAIN_UP_SQL.replaceAll(':p', ':gUp').replaceAll(':today', ':gToday')}) WHERE manager_id = :gSelf)`,
        params: { gUp: managerId, gToday: ctx.today, gSelf: id },
        error: () => refusal('manager_below', { field: managerField }),
      },
    );
  }

  const departmentChanged = body.departmentId !== undefined && body.departmentId !== (current.row.department?.id ?? null);
  if (departmentChanged && body.departmentId !== null && body.departmentId !== undefined) {
    guards.push({
      ok: `EXISTS (SELECT 1 FROM org_unit WHERE id = :gDepartment AND kind = 'department' AND archived = 0)`,
      params: { gDepartment: body.departmentId },
      error: () => refusal('department_not_found'),
    });
  }

  // The columns that change: only those that differ, from a fixed list, so no text of the request is ever SQL.
  const sets: string[] = [];
  const binds: Record<string, string | null> = { id, now: ctx.now };
  const fields: string[] = [];
  // The address is how sign-in finds a person, so it changes only before their first sign-in (the pilot only).
  const email = body.workEmail === undefined ? current.row.workEmail : normalEmail(body.workEmail);
  const emailChanged = email !== current.row.workEmail;
  if (emailChanged) {
    if (!isPilot(ctx) || current.row.signedInBefore === true) throw refusal('email_locked');
    if (!validEmail(email)) throw refusal('email_invalid');
    sets.push('work_email = :email');
    binds.email = email;
    fields.push('workEmail');
    // Both tested in the write's own transaction: the first sign-in and another person taking the address can race it.
    guards.push(
      { ok: `NOT EXISTS (SELECT 1 FROM person p ${SIGNED_IN_JOINS} WHERE p.id = :gEmailOf AND ${SIGNED_IN_SQL})`, params: { gEmailOf: id }, error: () => refusal('email_locked') },
      { ok: 'NOT EXISTS (SELECT 1 FROM person WHERE work_email = :gEmail AND id <> :gEmailFor)', params: { gEmail: email, gEmailFor: id }, error: () => refusal('email_in_use') },
    );
  }
  const name = body.displayName !== undefined && body.displayName !== current.row.displayName ? body.displayName : null;
  if (name !== null) {
    sets.push('display_name = :name');
    binds.name = name;
    fields.push('displayName');
  } else if (emailChanged && current.row.displayName === current.row.workEmail) {
    // An address standing in for a name follows the address.
    sets.push('display_name = :email');
  }
  if (body.designation !== undefined) {
    const designation = body.designation === null || body.designation === '' ? null : body.designation;
    if (designation !== current.row.designation) {
      sets.push('designation = :designation', 'designation_key = :designationKey');
      binds.designation = designation;
      binds.designationKey = designation === null ? null : designation.toLowerCase();
      fields.push('designation');
    }
  }
  // The company code is unique; the PMS employee ID beside it is never written here.
  const codeAfter = body.companyCode === undefined ? current.row.companyCode : body.companyCode;
  if (codeAfter !== current.row.companyCode) {
    sets.push('employee_number = :code');
    binds.code = codeAfter;
    fields.push('companyCode');
    if (codeAfter !== null) {
      if (isPersonaCode(codeAfter)) throw refusal('company_code_reserved');
      guards.push({
        ok: 'NOT EXISTS (SELECT 1 FROM person WHERE employee_number = :gCode AND id <> :gCodeOf)',
        params: { gCode: codeAfter, gCodeOf: id },
        error: () => refusal('company_code_in_use'),
      });
    }
  }
  if (departmentChanged) {
    sets.push('department_id = :department');
    binds.department = body.departmentId ?? null;
    fields.push('department');
  }
  if (body.employmentType !== undefined && body.employmentType !== current.row.employmentType) {
    sets.push('employment_type = :type');
    binds.type = body.employmentType;
    fields.push('employmentType');
  }
  const joinedChanged = body.joinedOn !== undefined && body.joinedOn !== current.row.joinedOn;
  if (joinedChanged) {
    sets.push('joined_on = :joinedOn');
    binds.joinedOn = body.joinedOn ?? null;
    fields.push('joinedOn');
  }
  if (managerChanged) fields.push('manager');
  if (fields.length === 0) return { person: current.row };

  const changes: Stmt[] = [];
  if (sets.length > 0) changes.push(prepare(ctx.db, `UPDATE person SET ${sets.join(', ')}, updated_at = :now, version = version + 1 WHERE id = :id`, binds));
  if (emailChanged) {
    changes.push(prepare(ctx.db, 'UPDATE ws_invitation SET email = :email WHERE person_id = :id', { email, id }));
    // Nothing could be sent to the personal address. Its unsent row would now read "email isn't set up", which is not why:
    // with no row the person reads as not invited yet, and "Resend invitation" makes it.
    if (!hasCompanyAddress(ctx.env, current.row.workEmail) && hasCompanyAddress(ctx.env, email)) {
      changes.push(prepare(ctx.db, 'DELETE FROM ws_invitation WHERE person_id = :id AND last_sent_at IS NULL', { id }));
    }
    changes.push(...clearAddressMismatchStmts(ctx, id, email, hasCompanyAddress(ctx.env, email)));
  }
  if (departmentChanged) changes.push(...departmentStmts(ctx, id, body.departmentId ?? null));
  if (joinedChanged) {
    changes.push(prepare(ctx.db, 'UPDATE employment_period SET joined_on = :joinedOn WHERE person_id = :id AND exited_on IS NULL', { id, joinedOn: body.joinedOn ?? null }));
  }
  if (managerChanged) changes.push(...managerStmts(ctx, id, managerId ?? null));
  if (isPilot(ctx)) {
    // The pilot pins what an admin sets by hand against the Keka feed (D-P5), here as in the org tree; and a department change
    // leaves the old department's pod and position behind.
    const designationChanged = fields.includes('designation');
    if (fields.includes('companyCode')) changes.push(...clearCodeMismatchStmts(ctx, id, current.row.companyCode, codeAfter));
    if (departmentChanged) changes.push(...leaveDepartmentStmts(ctx, id, current.row.department?.id ?? null));
    if (managerChanged) changes.push(upsertOrgOverrideStmt(ctx, id, 'manager', null));
    if (departmentChanged) changes.push(upsertOrgOverrideStmt(ctx, id, 'department', null));
    if (designationChanged) changes.push(upsertOrgOverrideStmt(ctx, id, 'designation', null));
  }
  if (sets.length > 0) changes.push(activity(ctx, { entityKind: 'person', entityId: id, action: 'updated', summary: 'Details were updated' }));
  if (managerChanged) changes.push(activity(ctx, { entityKind: 'person', entityId: id, action: 'manager_changed', summary: 'Manager was changed' }));

  // An admin whose joining date moves ahead, or whose address leaves the company domains, cannot sign in: the same guard
  // as removing the role.
  const startsLater = joinedChanged && body.joinedOn !== undefined && body.joinedOn > ctx.today;
  const losesAddress = emailChanged && !hasCompanyAddress(ctx.env, email);
  const leavesAdmins = current.row.isAdmin && (startsLater || losesAddress);
  if (leavesAdmins) guards.push(anotherAdminOk(ctx, id));
  const [read] = await wsWrite(ctx, changes, {
    audit: audit(ctx, { action: 'people.update', resource: 'person', ids: [id], subjectPersonId: id, basis: 'admin', fields }),
    reads: [adminRowStmt(ctx, id)],
    guards,
  });
  return { person: written(read) };
}

function written(read: readonly Readonly<Record<string, unknown>>[] | undefined): WsPeopleWritten['person'] {
  const row = read?.[0];
  if (row === undefined) throw notFound('person_unknown');
  return factsOf(row).row;
}

// ---------------------------------------------------------------------------------------------------------------
// The admin role

export async function setRole(ctx: WsContext, id: string, admin: boolean): Promise<WsPeopleWritten> {
  requireAdmin(ctx);
  const current = await loadFacts(ctx, id);
  if (current.row.isAdmin === admin) return { person: current.row }; // already so: nothing to write, nothing to audit

  let changes: Stmt[];
  let guard;
  if (admin) {
    if (current.status === 'exited') throw refusal('person_deactivated');
    const [grantId, approvalId] = [uuid(), uuid()];
    changes = [
      prepare(
        ctx.db,
        `INSERT INTO approval (id, kind, target_id, subject_person_id, requested_by_person_id, approver_roles_json, approvals_needed,
           state, decided_reason_code, expires_at, created_at, updated_at)
         VALUES (:id, 'role_grant', :grant, :p, :by, '["hr_admin"]', 1, 'approved', :reason, :expires, :now, :now)`,
        { id: approvalId, grant: grantId, p: id, by: ctx.actor.personId, reason: GRANT_REASON, expires: addMs(ctx.now, APPROVAL_LIFE_MS), now: ctx.now },
      ),
      prepare(
        ctx.db,
        `INSERT INTO role_grant (id, person_id, role, scope_kind, scope_json, state, valid_from, valid_to, requested_by_person_id,
           approval_id, bootstrap, created_at, updated_at)
         VALUES (:id, :p, 'hr_admin', 'global', '[]', 'active', :today, NULL, :by, :approval, 0, :now, :now)`,
        { id: grantId, p: id, today: ctx.today, by: ctx.actor.personId, approval: approvalId, now: ctx.now },
      ),
    ];
  } else {
    // A deploy's bootstrap addresses are admins at every sign-in: removing the role here would be undone by the next one.
    if (bootstrapAdmins(ctx.env.BOOTSTRAP_ADMIN_EMAIL).includes(current.row.workEmail)) throw refusal('bootstrap_admin');
    guard = anotherAdminGuard(ctx, id);
    changes = [
      prepare(ctx.db, `UPDATE role_grant SET state = 'revoked', updated_at = :now, version = version + 1 WHERE person_id = :p AND role = 'hr_admin' AND state = 'active'`, {
        p: id,
        now: ctx.now,
      }),
    ];
  }
  const [read] = await guardedWrite(ctx, guard, changes, {
    // a revoke that found no active grant (another request revoked it) records nothing
    audit: audit(ctx, { action: 'people.role', resource: 'role_grant', ids: [id], subjectPersonId: id, basis: 'admin', fields: ['role'] }, admin ? undefined : CHANGED),
    reads: [adminRowStmt(ctx, id)],
  });
  return { person: written(read) };
}

// ---------------------------------------------------------------------------------------------------------------
// Deactivate and reactivate

export async function deactivate(ctx: WsContext, id: string): Promise<WsPeopleWritten> {
  return (await deactivateWithPlan(ctx, id)).written;
}

/** `deactivate`, and the slash plan it carried out (null outside the pilot): the org tree's slash answers with what moved. */
export async function deactivateWithPlan(ctx: WsContext, id: string): Promise<{ readonly written: WsPeopleWritten; readonly slash: SlashPlan | null }> {
  requireAdmin(ctx);
  if (id === ctx.actor.personId) throw refusal('deactivate_self');
  const current = await loadFacts(ctx, id);
  if (current.status === 'exited') throw refusal('person_deactivated');
  // D-P3, the pilot only: slash-and-reparent direct reports (unassigned if Department Head / root, else shift up to the previous
  // parent). The full product leaves lines as they were: reactivating restores nothing, so it must not move anyone.
  const slash = ctx.env.PRODUCT === 'pilot' ? await buildSlashPlan(ctx, id) : null;
  // the person's own UPDATE comes first, then its line (made only if the UPDATE matched, so a person another request has just
  // deactivated is not deactivated twice); the audit event waits on the line
  const lineId = uuid();
  const [read] = await wsWrite(
    ctx,
    [
      prepare(ctx.db, `UPDATE person SET status = 'exited', exited_on = :today, updated_at = :now, version = version + 1 WHERE id = :id AND status <> 'exited'`, {
        id,
        today: ctx.today,
        now: ctx.now,
      }),
      activity(ctx, { id: lineId, entityKind: 'person', entityId: id, action: 'deactivated', summary: 'Was deactivated' }, CHANGED),
      // an employment period may not end before it began (a joining date still ahead)
      prepare(
        ctx.db,
        `UPDATE employment_period SET exited_on = CASE WHEN joined_on > :today THEN joined_on ELSE :today END WHERE person_id = :id AND exited_on IS NULL`,
        { id, today: ctx.today },
      ),
      ...(slash === null ? [] : slash.stmts),
      endSessionsStmt(ctx.db, id),
    ],
    {
      audit: audit(
        ctx,
        { action: 'people.update', resource: 'person', ids: [id, ...(slash === null ? [] : slash.reportIds)].slice(0, 100), subjectPersonId: id, basis: 'admin', fields: ['status', ...(slash !== null && slash.reportIds.length > 0 ? ['manager'] : [])] },
        lineMade(lineId),
      ),
      reads: [adminRowStmt(ctx, id)],
      // the last admin cannot be deactivated, and the slash plan holds only while what it was read from still stands
      guards: [...(current.row.isAdmin ? [anotherAdminOk(ctx, id)] : []), ...(slash === null ? [] : slash.guards)],
    },
  );
  return { written: { person: written(read) }, slash };
}

export async function reactivate(ctx: WsContext, id: string): Promise<WsPeopleWritten> {
  requireAdmin(ctx);
  const current = await loadFacts(ctx, id);
  if (current.status !== 'exited') throw refusal(current.suspended ? 'person_suspended' : 'person_active');
  const lineId = uuid();
  const [read] = await guardedWrite(
    ctx,
    undefined,
    [
      prepare(
        ctx.db,
        `UPDATE person SET status = 'active', exited_on = NULL, on_notice_since = NULL, updated_at = :now, version = version + 1 WHERE id = :id AND status = 'exited'`,
        { id, now: ctx.now },
      ),
      activity(ctx, { id: lineId, entityKind: 'person', entityId: id, action: 'reactivated', summary: 'Was reactivated' }, CHANGED),
      // The period that ended opens again (one a person, so nothing clashes, even on the day it was closed)...
      prepare(
        ctx.db,
        `UPDATE employment_period SET exited_on = NULL
          WHERE id = (SELECT e.id FROM employment_period e WHERE e.person_id = :id ORDER BY e.joined_on DESC, e.created_at DESC LIMIT 1) AND exited_on IS NOT NULL`,
        { id },
      ),
      // ...and a person who somehow has none gets one, because sign-in needs an open period.
      prepare(
        ctx.db,
        `INSERT INTO employment_period (id, person_id, joined_on, exited_on, team_change_id, created_at)
         SELECT :new, p.id, COALESCE(p.joined_on, :today), NULL, NULL, :now FROM person p
          WHERE p.id = :id AND NOT EXISTS (SELECT 1 FROM employment_period e WHERE e.person_id = p.id AND e.exited_on IS NULL)`,
        { new: uuid(), id, today: ctx.today, now: ctx.now },
      ),
    ],
    {
      audit: audit(ctx, { action: 'people.update', resource: 'person', ids: [id], subjectPersonId: id, basis: 'admin', fields: ['status'] }, lineMade(lineId)),
      reads: [adminRowStmt(ctx, id)],
    },
  );
  return { person: written(read) };
}

// ---------------------------------------------------------------------------------------------------------------
// Invite again

export async function invite(ctx: WsContext, id: string, mailer: MailSender | null): Promise<WsPeopleInvited> {
  requireAdmin(ctx);
  const current = await loadFacts(ctx, id);
  if (current.row.state !== 'invited') throw refusal('not_invited');
  if (!hasCompanyAddress(ctx.env, current.row.workEmail)) throw refusal('no_company_address');
  const sent = await sendInvitation(ctx, mailer, current.row.workEmail);
  const [read] = await wsWrite(ctx, [invitationStmt(ctx, id, current.row.workEmail, sent)], {
    audit: audit(ctx, { action: 'people.invite', resource: 'ws_invitation', ids: [id], subjectPersonId: id, basis: 'admin', fields: ['sendState'] }),
    reads: [invitationReadStmt(ctx, id)],
  });
  return { invitation: toInvitation(read?.[0]) };
}

