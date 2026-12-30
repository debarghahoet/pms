// What the people module reads: the SQL for the directory, the admin table, one person and the departments, and the
// mapping of each row to its contract shape. One place, so the reads and the answers of the writes (which read the
// row back in the same batch) say the same thing.
//
// A person's state is derived, never stored:
//   deactivated  they have left (status exited), are suspended, or their sign-in link is disabled;
//   active       they have signed in (the invitation was accepted, or their sign-in link is bound);
//   invited      anyone else: added, and never signed in.
import type { WsPeopleAdminRow, WsPeopleCard, WsPeopleDepartment, WsPeopleState } from '@pms/contracts/api';
import { primaryLine } from '@pms/policy';
import { activePerson, type SqlParams, type Stmt, prepare, type WsContext, type WsRow } from '../core/index.ts';
import { onCompanyDomain } from '../core/domains.ts';
import { allowedDomains } from './rules.ts';

const LINE = primaryLine('rl');

/** SQL: a person `p` who holds hr_admin today (binds `:today`). */
export const adminInForce = (p: string): string =>
  `EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = ${p} AND g.role = 'hr_admin' AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today))`;

/** The joins `SIGNED_IN_SQL` reads, over a person `p`. */
export const SIGNED_IN_JOINS = `LEFT JOIN identity_link il ON il.person_id = p.id
    LEFT JOIN ws_invitation i ON i.person_id = p.id`;

/**
 * SQL: person `p` has signed in at least once. A Google account is bound, or was (`bound_at` stays through an admin's reset),
 * or their invitation was accepted.
 */
export const SIGNED_IN_SQL = `(il.google_sub IS NOT NULL OR il.bound_at IS NOT NULL OR COALESCE(il.state, 'unbound') <> 'unbound' OR i.accepted_at IS NOT NULL)`;

/** SQL: the derived state of person `p`, with `il` their identity link and `i` their invitation. */
const STATE_SQL = `CASE
    WHEN p.status = 'exited' OR p.suspended = 1 OR il.state = 'disabled' THEN 'deactivated'
    WHEN ${SIGNED_IN_SQL} THEN 'active'
    ELSE 'invited'
  END`;

const FROM = `person p
    LEFT JOIN org_unit u ON u.id = p.department_id
    LEFT JOIN reporting_line rl ON rl.person_id = p.id AND ${LINE}
    LEFT JOIN person m ON m.id = rl.manager_person_id
    ${SIGNED_IN_JOINS}`;

/** SQL: the only refusal open for person `p` is a renamed Google address, which a reset does not fix, so it isn't offered. */
const ONLY_RENAMED = `(EXISTS (SELECT 1 FROM pilot_signin_problem s WHERE s.person_id = p.id AND s.reason = 'email_mismatch')
    AND NOT EXISTS (SELECT 1 FROM pilot_signin_problem s WHERE s.person_id = p.id AND s.reason <> 'email_mismatch'))`;

const ADMIN_COLUMNS = `p.id, p.display_name, p.pms_employee_id, p.employee_number, p.work_email, p.designation, p.employment_type, p.joined_on, p.exited_on, p.status, p.suspended,
    p.department_id, u.name AS department_name, rl.manager_person_id AS manager_id, m.display_name AS manager_name,
    ${STATE_SQL} AS state, ${adminInForce('p.id')} AS is_admin,
    i.send_state, i.invited_at, i.last_sent_at, ${SIGNED_IN_SQL} AS signed_in_before,
    (il.state IS NOT 'disabled' AND (il.person_id IS NULL OR il.state <> 'unbound' OR il.bound_at IS NOT NULL) AND NOT ${ONLY_RENAMED}) AS resettable,
    ${onCompanyDomain('p.work_email')} AS can_sign_in`;

/** The bind `ADMIN_COLUMNS` needs beside `:today`. */
const domainsOf = (ctx: WsContext): string => JSON.stringify(allowedDomains(ctx.env));

/** LIKE's wildcards and its escape character, escaped for `ESCAPE '\'`. */
const likeLiteral = (text: string): string => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

interface Filters {
  readonly q?: string | undefined;
  readonly departmentId?: string | undefined;
}

/**
 * D1 refuses a LIKE pattern longer than 50 bytes ("pattern too complex", a 500). The longest pattern here is
 * `% <text>%`, so the escaped text keeps to 47 bytes, cut at a character; a longer search also has to contain the whole
 * text (`instr`), so cutting it never widens the answer.
 */
const LIKE_TEXT_BYTES = 47;

function likeText(text: string): { literal: string; cut: boolean } {
  const encoder = new TextEncoder();
  let literal = '';
  for (const ch of text) {
    const next = literal + likeLiteral(ch);
    if (encoder.encode(next).length > LIKE_TEXT_BYTES) return { literal, cut: true };
    literal = next;
  }
  return { literal, cut: false };
}

/**
 * The WHERE terms and binds for a search and a department; each term starts with ` AND`. The search matches the start
 * of any word of the name and, only where `byEmail` (the admin table, which shows addresses and ids), the start of the
 * work address, the PMS employee ID or the company code: the directory matches none of them, or anyone could test one
 * letter by letter.
 */
function filterTerms({ q, departmentId }: Filters, byEmail: boolean): { sql: string; params: SqlParams } {
  const text = (q ?? '').trim();
  let sql = '';
  const params: Record<string, string> = {};
  if (text !== '') {
    const { literal, cut } = likeText(text);
    const email = byEmail ? ['work_email', 'pms_employee_id', 'employee_number'].map((c) => ` OR p.${c} LIKE :starts ESCAPE '\\'`).join('') : '';
    sql += ` AND (p.display_name LIKE :starts ESCAPE '\\' OR p.display_name LIKE :word ESCAPE '\\'${email})`;
    params.starts = `${literal}%`;
    params.word = `% ${literal}%`;
    if (cut) {
      sql += ` AND (instr(lower(p.display_name), lower(:whole)) > 0${byEmail ? ' OR instr(lower(p.work_email), lower(:whole)) > 0 OR instr(lower(p.employee_number), lower(:whole)) > 0' : ''})`;
      params.whole = text;
    }
  }
  if (departmentId !== undefined) {
    sql += ' AND p.department_id = :department';
    params.department = departmentId;
  }
  return { sql, params };
}

// ---------------------------------------------------------------------------------------------------------------
// The directory

/** A manager who has left (or is suspended) is unknown to a colleague, as on a person's page: the card names none. */
const CARD_COLUMNS = `p.id, p.display_name, p.designation, p.department_id, u.name AS department_name,
    CASE WHEN ${activePerson('m')} THEN m.id END AS manager_id, CASE WHEN ${activePerson('m')} THEN m.display_name END AS manager_name`;

/** The directory's page and its total, as two statements of one read batch. */
export function directoryStmts(ctx: WsContext, filters: Filters, limit: number, offset: number): [Stmt, Stmt] {
  const { sql, params } = filterTerms(filters, false);
  const where = `WHERE ${activePerson('p')}${sql}`;
  return [
    prepare(ctx.db, `SELECT ${CARD_COLUMNS} FROM ${FROM} ${where} ORDER BY p.display_name, p.id LIMIT :limit OFFSET :offset`, {
      ...params,
      today: ctx.today,
      limit,
      offset,
    }),
    prepare(ctx.db, `SELECT COUNT(*) AS n FROM ${FROM} ${where}`, { ...params, today: ctx.today }),
  ];
}

export function toCard(row: WsRow): WsPeopleCard {
  const r = row as Record<string, string | null>;
  return {
    id: String(r.id),
    displayName: String(r.display_name),
    designation: r.designation ?? null,
    department: r.department_id === null || r.department_id === undefined ? null : { id: r.department_id, name: String(r.department_name) },
    manager: r.manager_id === null || r.manager_id === undefined ? null : { id: r.manager_id, displayName: String(r.manager_name) },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The admin table and one person as the admin sees them

/** The admin table's page, and each state's count under the same search and department (two statements). */
export function rosterStmts(ctx: WsContext, filters: Filters & { readonly state?: WsPeopleState | undefined }, limit: number, offset: number): [Stmt, Stmt] {
  const { sql, params } = filterTerms(filters, true);
  const byState = filters.state === undefined ? '' : ` AND (${STATE_SQL}) = :state`;
  return [
    prepare(ctx.db, `SELECT ${ADMIN_COLUMNS} FROM ${FROM} WHERE 1 = 1${sql}${byState} ORDER BY p.display_name, p.id LIMIT :limit OFFSET :offset`, {
      ...params,
      ...(filters.state === undefined ? {} : { state: filters.state }),
      today: ctx.today,
      domains: domainsOf(ctx),
      limit,
      offset,
    }),
    prepare(ctx.db, `SELECT state, COUNT(*) AS n FROM (SELECT ${STATE_SQL} AS state FROM ${FROM} WHERE 1 = 1${sql}) GROUP BY state`, {
      ...params,
      today: ctx.today,
    }),
  ];
}

/** One person with every column the admin's row needs. */
export function adminRowStmt(ctx: WsContext, id: string): Stmt {
  return prepare(ctx.db, `SELECT ${ADMIN_COLUMNS} FROM ${FROM} WHERE p.id = :id`, { id, today: ctx.today, domains: domainsOf(ctx) });
}

/** How many people who have not left report to `id` today. */
export function reportCountStmt(ctx: WsContext, id: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT COUNT(*) AS n FROM reporting_line rl JOIN person p ON p.id = rl.person_id WHERE rl.manager_person_id = :id AND ${LINE} AND ${activePerson('p')}`,
    { id, today: ctx.today },
  );
}

export interface PersonFacts {
  readonly row: WsPeopleAdminRow;
  /** The raw `person.status` and `person.suspended`, which the contract's state folds together. */
  readonly status: string;
  readonly suspended: boolean;
}

export function toAdminRow(row: WsRow): WsPeopleAdminRow {
  const r = row as Record<string, string | number | null>;
  return {
    id: String(r.id),
    displayName: String(r.display_name),
    pmsEmployeeId: String(r.pms_employee_id),
    companyCode: (r.employee_number as string | null) ?? null,
    workEmail: String(r.work_email),
    designation: (r.designation as string | null) ?? null,
    department: r.department_id === null ? null : { id: String(r.department_id), name: String(r.department_name) },
    manager: r.manager_id === null ? null : { id: String(r.manager_id), displayName: String(r.manager_name) },
    employmentType: r.employment_type as WsPeopleAdminRow['employmentType'],
    joinedOn: (r.joined_on as string | null) ?? null,
    exitedOn: (r.exited_on as string | null) ?? null,
    state: r.state as WsPeopleState,
    isAdmin: r.is_admin === 1,
    invitation:
      r.send_state === null
        ? null
        : { sendState: r.send_state as 'not_configured' | 'sent' | 'failed', invitedAt: String(r.invited_at), lastSentAt: (r.last_sent_at as string | null) ?? null },
    canSignIn: r.can_sign_in === 1,
    signedInBefore: r.signed_in_before === 1,
    signInResettable: r.resettable === 1,
  };
}

export const factsOf = (row: WsRow): PersonFacts => ({ row: toAdminRow(row), status: String(row.status), suspended: row.suspended === 1 });

// ---------------------------------------------------------------------------------------------------------------
// A person's page: the same columns as the org helpers' `WsPerson`, plus whether they have left

const PERSON_COLUMNS = `p.id, p.display_name, p.designation, u.id AS department_id, u.name AS department_name`;
const PERSON_FROM = `person p LEFT JOIN org_unit u ON u.id = p.department_id`;

/**
 * The person, their manager, their direct reports (at most `reportsMax`) and how many there are: four statements. A
 * manager who has left is named only to an admin (who can change the line); to everyone else they are unknown.
 */
export function pageStmts(ctx: WsContext, id: string, reportsMax: number): [Stmt, Stmt, Stmt, Stmt] {
  const params = { id, today: ctx.today };
  const managerLeft = ctx.actor.isAdmin ? '' : ` AND ${activePerson('p')}`;
  return [
    prepare(ctx.db, `SELECT ${PERSON_COLUMNS}, p.status, p.suspended FROM ${PERSON_FROM} WHERE p.id = :id`, { id }),
    prepare(
      ctx.db,
      `SELECT ${PERSON_COLUMNS} FROM reporting_line rl JOIN person p ON p.id = rl.manager_person_id LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE rl.person_id = :id AND ${LINE}${managerLeft} ORDER BY rl.valid_from DESC LIMIT 1`,
      params,
    ),
    prepare(
      ctx.db,
      `SELECT ${PERSON_COLUMNS} FROM reporting_line rl JOIN person p ON p.id = rl.person_id LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE rl.manager_person_id = :id AND ${LINE} AND ${activePerson('p')} ORDER BY p.display_name, p.id LIMIT :max`,
      { ...params, max: reportsMax },
    ),
    reportCountStmt(ctx, id),
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Departments

const HEAD_IN_FORCE = `h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)`;

/** Departments that are not archived, by name; `id` narrows to one. */
export function departmentsStmt(ctx: WsContext, id?: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT u.id, u.name, pu.id AS parent_id, pu.name AS parent_name, pu.kind AS parent_kind, hp.id AS head_id, hp.display_name AS head_name,
            (SELECT COUNT(*) FROM person x WHERE x.department_id = u.id AND ${activePerson('x')}) AS people_count
       FROM org_unit u
       LEFT JOIN org_unit pu ON pu.id = u.parent_id
       LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
       LEFT JOIN person hp ON hp.id = h.head_person_id
      WHERE u.kind = 'department' AND u.archived = 0${id === undefined ? '' : ' AND u.id = :id'}
      ORDER BY u.name, u.id LIMIT 500`,
    id === undefined ? { today: ctx.today } : { today: ctx.today, id },
  );
}

/** A department row; `full` false is what everyone but an admin sees: the name and the count, nothing about its shape. */
export function toDepartment(row: WsRow, full: boolean): WsPeopleDepartment {
  const r = row as Record<string, string | number | null>;
  const parent = full && r.parent_id !== null && r.parent_kind === 'department' ? { id: String(r.parent_id), name: String(r.parent_name) } : null;
  const head = full && r.head_id !== null ? { id: String(r.head_id), displayName: String(r.head_name) } : null;
  return { id: String(r.id), name: String(r.name), parent, head, peopleCount: Number(r.people_count) };
}
