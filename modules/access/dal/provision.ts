// Making a person who can sign in (08 §8.2, §A1.2; AZ-10, AZ-11): the people admin's provisionPerson, and the bootstrap
// admin a deploy names in BOOTSTRAP_ADMIN_EMAIL, which is how an empty database gets its first person. One batch
// each, so a person never exists without the rows sign-in and the org queries read: their ref for the audit trail
// (AZ-105), an unbound identity link (AZ-10), an open employment period (the access basis, engine/eligibility.ts),
// their own row in today's primary graph, and their department, line and role grants when given.
import { type AuditActor, type AuditContext, auditInsert } from '@pms/audit';
import { ROLES, type Role } from '@pms/contracts/api';
import { guardExists, prepare, readBatch, runBatch, type Stmt } from '@pms/platform/db';
import { AppError, isAppError } from '@pms/platform/errors';
import { isUuid, uuid } from '@pms/platform/ids';
import type { Budget } from '@pms/platform/quota';
import { addMs, type IsoDate, type IsoInstant, isIsoDate, istDate } from '@pms/platform/time';
import { isPersonaCode } from '../engine/personas.ts';

export const EMPLOYMENT_TYPES = ['employee', 'intern', 'contract', 'unknown'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** `person.display_name` and `person.work_email` share the limit: an address stands in for the name until sign-in. */
const MAX_NAME = 120;
/** A company code (Keka's `employeeNumber`, kept in `person.employee_number`) is 1 to 40 characters. */
const MAX_CODE = 40;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A well-formed address that fits: one `@`, a dot in the domain, no space. `email` is already normalised. */
export const validEmail = (email: string): boolean => email.length <= MAX_NAME && EMAIL.test(email);
const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(ROLES);
/** `approval.expires_at` is NOT NULL; an approval decided at once never waits, so 14 days is only the column's value. */
const APPROVAL_LIFE_MS = 14 * 24 * 3600_000;

/** A granted role. `scope` is department ids for `hrbp` and programme ids for `programme_owner`; the rest are global. */
export interface ProvisionRole {
  readonly role: Role;
  readonly scope?: readonly string[];
}

export interface ProvisionPersonInput {
  /** The work address the person signs in with. Stored lower case; it must be unique. */
  readonly workEmail: string;
  /** Without one, the address stands in until the first sign-in brings the account's name. */
  readonly displayName?: string | null;
  /** `employee` unless given. */
  readonly employmentType?: EmploymentType;
  /** `YYYY-MM-DD` (IST). Today unless given; a later date lets the person sign in only from that day. */
  readonly joinedOn?: string | null;
  readonly designation?: string | null;
  /** The company's own code for them (Keka's `employeeNumber`): unique. Not the PMS employee ID, which the database gives. */
  readonly companyCode?: string | null;
  /** An `org_unit` of kind `department` that is not archived. */
  readonly departmentId?: string | null;
  /** Their primary manager from today: a person who has not left. */
  readonly managerPersonId?: string | null;
  readonly roles?: readonly ProvisionRole[];
  /**
   * When given (ALLOWED_HD's list), an address in any other domain is refused: it could never sign in (AZ-08). The pilot's
   * creators leave it out: there a person without a company address exists and cannot sign in until HR gives them one.
   */
  readonly allowedDomains?: readonly string[];
}

export type ProvisionRefusal =
  | 'email_invalid'
  | 'email_domain_not_allowed'
  | 'email_in_use'
  | 'company_code_invalid'
  | 'company_code_in_use'
  | 'company_code_reserved'
  | 'name_invalid'
  | 'designation_invalid'
  | 'joining_date_invalid'
  | 'department_not_found'
  | 'manager_not_found'
  | 'role_invalid';

export type ProvisionResult =
  /** `reads` are the rows of the `also` reads, in order, read after the writes in the same batch. */
  | { readonly ok: true; readonly personId: string; readonly personRef: string; readonly reads: readonly (readonly Row[])[] }
  | { readonly ok: false; readonly refusal: ProvisionRefusal };

/**
 * More statements for the batch that makes the person, built once their ids are known: what must exist with them or not
 * at all (an invitation, a history line, the admin's own audit events), and SELECTs to read back after the writes. They
 * run after the person's own rows, in the same transaction: if any fails, no person is made.
 */
export interface ProvisionAlso {
  readonly changes?: readonly Stmt[];
  readonly audit?: readonly Stmt[];
  readonly reads?: readonly Stmt[];
}

/** Who adds the person and where the request came from. The workspace's handler context has this shape. */
export interface ProvisionContext {
  readonly now: IsoInstant;
  readonly budget: Budget;
  /** The signed-in admin. The caller has checked they may add people; this function only records them. */
  readonly actor: { readonly personId: string; readonly personRef: string | null };
  readonly request: AuditContext;
}

type Row = Record<string, unknown>;

interface NewPerson {
  readonly id: string;
  readonly ref: string;
  readonly email: string;
  readonly displayName: string;
  readonly employmentType: EmploymentType;
  readonly joinedOn: IsoDate;
  readonly designation: string | null;
  readonly companyCode: string | null;
  readonly departmentId: string | null;
  readonly createdVia: 'hr' | 'bootstrap';
  readonly teamChangeId: string | null;
}

/** The address as stored and compared: trimmed and lower case (AZ-10; `person_work_email`). */
export function normalEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** A display name as stored: trimmed, 1 to 120 characters, or null when there is none. */
function cleanName(raw: string | null | undefined): string | null | 'invalid' {
  if (raw === null || raw === undefined) return null;
  const name = raw.trim();
  if (name === '') return null;
  return name.length <= MAX_NAME ? name : 'invalid';
}

/** A company code as stored: trimmed, 1 to 40 characters, or null when there is none. */
function cleanCode(raw: string | null | undefined): string | null | 'invalid' {
  const code = raw?.trim() ?? '';
  if (code === '') return null;
  return code.length <= MAX_CODE ? code : 'invalid';
}

/** The rows every person has, in foreign-key order. The PMS employee ID is not written here: `trg_person_pms_employee_id_assign` gives it in this same batch. */
function personStmts(db: D1Database, p: NewPerson, now: IsoInstant): Stmt[] {
  return [
    prepare(
      db,
      `INSERT INTO person (id, work_email, display_name, designation, designation_key, department_id, employment_type,
         joined_on, status, created_via, created_at, updated_at, employee_number)
       VALUES (:id, :email, :name, :designation, :designationKey, :department, :type, :joinedOn, 'active', :via, :now, :now, :code)`,
      {
        id: p.id,
        email: p.email,
        name: p.displayName,
        designation: p.designation,
        designationKey: p.designation === null ? null : p.designation.toLowerCase(),
        department: p.departmentId,
        type: p.employmentType,
        joinedOn: p.joinedOn,
        via: p.createdVia,
        now,
        code: p.companyCode,
      },
    ),
    prepare(db, 'INSERT INTO person_ref (ref, person_id, created_at) VALUES (:ref, :id, :now)', { ref: p.ref, id: p.id, now }),
    prepare(
      db,
      `INSERT INTO identity_link (person_id, google_sub, bound_email, state, created_at, updated_at)
       VALUES (:id, NULL, NULL, 'unbound', :now, :now)`,
      { id: p.id, now },
    ),
  ];
}

/** After the team change, when there is one: the open period, and the person's own row in the primary graph. */
function employmentStmts(db: D1Database, p: NewPerson, now: IsoInstant): Stmt[] {
  return [
    prepare(
      db,
      `INSERT INTO employment_period (id, person_id, joined_on, exited_on, team_change_id, created_at)
       VALUES (:id, :p, :joinedOn, NULL, :change, :now)`,
      { id: uuid(), p: p.id, joinedOn: p.joinedOn, change: p.teamChangeId, now },
    ),
    prepare(db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:p, :p, 0)', { p: p.id }),
  ];
}

/**
 * An active role grant with the approval row `role_grant_active` asks for. The workspace has one approver, the admin
 * who grants (or, for a bootstrap address, the deploy's configuration), so the approval is recorded as decided at
 * once with no second person, and `decided_reason_code` says which. `bootstrap = 1` is not used: only one row per
 * role may carry it (`ux_role_grant_bootstrap`), and a deploy may name several bootstrap addresses.
 */
function grantStmts(
  db: D1Database,
  g: { readonly personId: string; readonly role: Role; readonly scope: readonly string[]; readonly requestedBy: string; readonly reason: string },
  now: IsoInstant,
): Stmt[] {
  const [grantId, approvalId] = [uuid(), uuid()];
  const scopeKind = g.role === 'hrbp' ? 'departments' : g.role === 'programme_owner' ? 'programme' : 'global';
  return [
    prepare(
      db,
      `INSERT INTO approval (id, kind, target_id, subject_person_id, requested_by_person_id, approver_roles_json,
         approvals_needed, state, decided_reason_code, expires_at, created_at, updated_at)
       VALUES (:id, 'role_grant', :grant, :p, :by, '["hr_admin"]', 1, 'approved', :reason, :expires, :now, :now)`,
      { id: approvalId, grant: grantId, p: g.personId, by: g.requestedBy, reason: g.reason, expires: addMs(now, APPROVAL_LIFE_MS), now },
    ),
    prepare(
      db,
      `INSERT INTO role_grant (id, person_id, role, scope_kind, scope_json, state, valid_from, valid_to,
         requested_by_person_id, approval_id, bootstrap, created_at, updated_at)
       VALUES (:id, :p, :role, :scopeKind, :scope, 'active', :today, NULL, :by, :approval, 0, :now, :now)`,
      {
        id: grantId,
        p: g.personId,
        role: g.role,
        scopeKind,
        scope: JSON.stringify(scopeKind === 'global' ? [] : g.scope),
        today: istDate(now),
        by: g.requestedBy,
        approval: approvalId,
        now,
      },
    ),
  ];
}

/** Each role once, with the scope its kind needs; null when a role is unknown, repeated or missing its scope. */
function cleanRoles(roles: readonly ProvisionRole[]): readonly Required<ProvisionRole>[] | null {
  const seen = new Set<string>();
  const out: Required<ProvisionRole>[] = [];
  for (const r of roles) {
    if (!KNOWN_ROLES.has(r.role) || seen.has(r.role)) return null;
    seen.add(r.role);
    const scope = r.scope ?? [];
    const scoped = r.role === 'hrbp' || r.role === 'programme_owner';
    if (scoped ? scope.length === 0 || !scope.every((id) => isUuid(id)) || new Set(scope).size !== scope.length : scope.length > 0) return null;
    out.push({ role: r.role, scope });
  }
  return out;
}

const BY_CODE = 'SELECT 1 AS hit FROM person p WHERE p.employee_number = :code';

const BY_EMAIL = 'SELECT p.id, (SELECT r.ref FROM person_ref r WHERE r.person_id = p.id) AS ref FROM person p WHERE p.work_email = :email';

/**
 * Adds a person who can sign in from their joining date (given an address that can) and appears in the org queries at once. A refusal writes
 * nothing. The person is `active`; a joining date ahead of today is what keeps them out until then (AZ-11 b). Their
 * department and line start today, since that is when this request says so, whatever the joining date.
 */
export async function provisionPerson(
  db: D1Database,
  input: ProvisionPersonInput,
  ctx: ProvisionContext,
  also?: (made: { readonly personId: string; readonly personRef: string }) => ProvisionAlso,
): Promise<ProvisionResult> {
  const no = (refusal: ProvisionRefusal): ProvisionResult => ({ ok: false, refusal });
  const { now, budget, actor } = ctx;
  const today = istDate(now);

  const email = normalEmail(input.workEmail);
  if (!validEmail(email)) return no('email_invalid');
  const domain = email.slice(email.lastIndexOf('@') + 1);
  if (input.allowedDomains !== undefined && !input.allowedDomains.map((d) => d.trim().toLowerCase()).includes(domain)) {
    return no('email_domain_not_allowed');
  }
  const name = cleanName(input.displayName);
  if (name === 'invalid') return no('name_invalid');
  const designation = cleanName(input.designation);
  if (designation === 'invalid') return no('designation_invalid');
  const joinedOn = input.joinedOn ?? today;
  if (!isIsoDate(joinedOn)) return no('joining_date_invalid');
  const companyCode = cleanCode(input.companyCode);
  if (companyCode === 'invalid') return no('company_code_invalid');
  if (companyCode !== null && isPersonaCode(companyCode)) return no('company_code_reserved');
  const roles = cleanRoles(input.roles ?? []);
  if (roles === null) return no('role_invalid');
  const departmentId = input.departmentId ?? null;
  const managerId = input.managerPersonId ?? null;
  if (departmentId !== null && !isUuid(departmentId)) return no('department_not_found');
  if (managerId !== null && !isUuid(managerId)) return no('manager_not_found');

  const [taken, department, manager, code] = await readBatch(
    db,
    [
      prepare(db, BY_EMAIL, { email }),
      prepare(db, `SELECT 1 AS hit FROM org_unit u WHERE u.id = :d AND u.kind = 'department' AND u.archived = 0`, { d: departmentId }),
      prepare(db, `SELECT 1 AS hit FROM person m WHERE m.id = :m AND m.status <> 'exited'`, { m: managerId }),
      prepare(db, BY_CODE, { code: companyCode }),
    ],
    budget,
  );
  if ((taken?.results.length ?? 0) > 0) return no('email_in_use');
  if ((code?.results.length ?? 0) > 0) return no('company_code_in_use');
  if (departmentId !== null && (department?.results.length ?? 0) === 0) return no('department_not_found');
  if (managerId !== null && (manager?.results.length ?? 0) === 0) return no('manager_not_found');

  const person: NewPerson = {
    id: uuid(),
    ref: uuid(),
    email,
    displayName: name ?? email,
    employmentType: input.employmentType ?? 'employee',
    joinedOn,
    designation,
    companyCode,
    departmentId,
    createdVia: 'hr',
    teamChangeId: uuid(),
  };
  const change = person.teamChangeId as string;
  const changes: Stmt[] = [
    ...personStmts(db, person, now),
    // The joiner as a team change (§A1.2): what the period, the department and the line name as their source.
    prepare(
      db,
      `INSERT INTO team_change (id, kind, subject_person_id, requested_by_person_id, requested_by_role, to_manager_person_id,
         to_department_id, effective_on, state, applied_at, created_at, updated_at)
       VALUES (:id, 'joiner', :p, :by, 'hr_admin', :manager, :department, :joinedOn, 'applied', :now, :now, :now)`,
      { id: change, p: person.id, by: actor.personId, manager: managerId, department: departmentId, joinedOn, now },
    ),
    ...employmentStmts(db, person, now),
  ];
  if (departmentId !== null) {
    changes.push(
      prepare(
        db,
        `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, team_change_id,
           set_by_person_id, created_at)
         VALUES (:id, :p, :d, 'department', :today, NULL, 'hr', :change, :by, :now)`,
        { id: uuid(), p: person.id, d: departmentId, today, change, by: actor.personId, now },
      ),
    );
  }
  if (managerId !== null) {
    changes.push(
      prepare(
        db,
        `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, team_change_id, created_at)
         VALUES (:id, :p, :m, 'primary', :today, NULL, 'hr_correction', :change, :now)`,
        { id: uuid(), p: person.id, m: managerId, today, change, now },
      ),
      // Today's primary graph: the manager, then everyone above them. A manager with no rows of their own yet
      // (made outside this function) still becomes the person's direct ancestor.
      prepare(db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:m, :p, 1)', { m: managerId, p: person.id }),
      prepare(
        db,
        `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth)
         SELECT a.ancestor_id, :p, a.depth + 1 FROM org_ancestor a WHERE a.descendant_id = :m AND a.ancestor_id <> :p`,
        { m: managerId, p: person.id },
      ),
    );
  }
  for (const r of roles) {
    changes.push(...grantStmts(db, { personId: person.id, role: r.role, scope: r.scope, requestedBy: actor.personId, reason: 'workspace_admin' }, now));
  }

  const auditActor: AuditActor = actor.personRef === null ? { type: 'system' } : { type: 'person', ref: actor.personRef };
  const audit = auditInsert(
    db,
    {
      at: now,
      actor: auditActor,
      context: ctx.request,
      action: 'team.joiner',
      resource: { type: 'team_change', ids: [change] },
      subjectPersonId: person.id,
      details: { effectiveOn: joinedOn },
    },
    { kind: 'none' },
  );
  // The department and the manager are re-checked as the batch runs; a race lost there is a 409 for the caller.
  const guard = guardExists(
    db,
    'provision_changed',
    `SELECT 1 WHERE (:d IS NULL OR EXISTS (SELECT 1 FROM org_unit u WHERE u.id = :d AND u.kind = 'department' AND u.archived = 0))
       AND (:m IS NULL OR EXISTS (SELECT 1 FROM person m WHERE m.id = :m AND m.status <> 'exited'))`,
    { d: departmentId, m: managerId },
  );
  const extra = also?.({ personId: person.id, personRef: person.ref });
  let out: Awaited<ReturnType<typeof runBatch>>;
  try {
    out = await runBatch(
      db,
      { guard, changes: [...changes, ...(extra?.changes ?? [])], audit: [audit, ...(extra?.audit ?? [])], outbox: [], reads: extra?.reads ?? [] },
      { budget },
    );
  } catch (e) {
    // Another request added the address (`ux_person_email`) or the company code (`uq_person_employee_number`) between the read and the batch.
    if (isAppError(e) && e.code === 'CONFLICT_DUPLICATE') {
      const [again] = companyCode === null ? [] : await readBatch(db, [prepare(db, BY_CODE, { code: companyCode })], budget);
      return no((again?.results.length ?? 0) > 0 ? 'company_code_in_use' : 'email_in_use');
    }
    throw e;
  }
  return { ok: true, personId: person.id, personRef: person.ref, reads: out.replayed ? [] : out.reads.map((r) => r.results as Row[]) };
}

/** `BOOTSTRAP_ADMIN_EMAIL`: one or more addresses, comma-separated, compared lower case. */
export function bootstrapAdmins(raw: unknown): readonly string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map(normalEmail)
    .filter((a) => a !== '');
}

/** An `hr_admin` grant in force on `:today` for the person `person` names in the statement. */
const adminInForce = (person: string) => `EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = ${person} AND g.role = 'hr_admin'
  AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today))`;

/**
 * For a verified sign-in whose address the deploy names as a bootstrap admin, and for no other: the person exists and
 * holds `hr_admin`. Called after the ID token's checks and before the sign-in reads the person, so the ordinary
 * sign-in then finds them (AZ-10's link, AZ-11's eligibility and the lock still apply; this lifts nobody's
 * suspension or exit). A person made here is the token's, so the name comes from it. The audit trail gets a
 * `team.joiner` event by the system for a new person; the action list has no name for a grant alone.
 */
export async function ensureBootstrapAdmin(
  db: D1Database,
  who: { readonly email: string; readonly name: string | null },
  ctx: { readonly now: IsoInstant; readonly request: AuditContext },
  budget: Budget,
): Promise<void> {
  const { now } = ctx;
  const today = istDate(now);
  const email = normalEmail(who.email);
  if (email.length > MAX_NAME || !EMAIL.test(email)) throw new AppError('INTERNAL', { reason: 'bootstrap_email_invalid' });
  const [found] = await readBatch(
    db,
    [prepare(db, `SELECT p.id, ${adminInForce('p.id')} AS admin FROM person p WHERE p.work_email = :email`, { email, today })],
    budget,
  );
  const row = found?.results[0] as Row | undefined;
  if (row?.admin === 1) return;

  const existing = typeof row?.id === 'string' ? row.id : null;
  const cleaned = cleanName(who.name);
  const person: NewPerson = {
    id: existing ?? uuid(),
    ref: uuid(),
    email,
    displayName: cleaned === null || cleaned === 'invalid' ? email : cleaned,
    employmentType: 'employee',
    joinedOn: today,
    designation: null,
    companyCode: null,
    departmentId: null,
    createdVia: 'bootstrap',
    teamChangeId: null,
  };
  const grant = grantStmts(db, { personId: person.id, role: 'hr_admin', scope: [], requestedBy: person.id, reason: 'bootstrap_admin' }, now);
  const created = existing === null;
  const plan = {
    // A second request for the same address may have won: then there is nothing left to do.
    guard: guardExists(
      db,
      'bootstrap_done',
      created ? 'SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM person p WHERE p.work_email = :email)' : `SELECT 1 WHERE NOT ${adminInForce(':p')}`,
      created ? { email } : { p: person.id, today },
    ),
    changes: created ? [...personStmts(db, person, now), ...employmentStmts(db, person, now), ...grant] : grant,
    audit: created
      ? [
          auditInsert(
            db,
            {
              at: now,
              actor: { type: 'system' },
              context: ctx.request,
              action: 'team.joiner',
              resource: { type: 'person', ids: [] },
              subjectPersonId: person.id,
              reasonCode: 'bootstrap_admin',
              details: { effectiveOn: today },
            },
            { kind: 'none' },
          ),
        ]
      : [],
    outbox: [],
  };
  try {
    await runBatch(db, plan, { budget });
  } catch (e) {
    if (isAppError(e) && (e.code === 'CONFLICT_STATE' || e.code === 'CONFLICT_DUPLICATE')) return;
    throw e;
  }
}
