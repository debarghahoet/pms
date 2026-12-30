// Who is who, for authorisation and pickers (docs/dev/workspace.md). Read from the organisation's own tables, on the
// request's business date:
// - active: `person.status` is 'active' or 'on_notice' and `person.suspended` is 0;
// - manager of X: X's primary `reporting_line` in force today (not voided, valid_from <= today < valid_to) names
//   them, or names someone whose own line leads to them. The walk is capped, so a loop in the data ends;
// - admin: an hr_admin `role_grant` that is active and in force today;
// - department: `person.department_id`, an `org_unit` row.
// Each helper is one query against the request's budget.
import type { WsPerson } from '@pms/contracts/api';
import { primaryLine } from '@pms/policy';
import type { WsContext } from './context.ts';
import { allowedDomains, onCompanyDomain } from './domains.ts';
import { prepare, type Stmt, wsAll, wsFirst, wsRead, type WsRow } from './db.ts';

/** How far up or down a chain the walk goes; a deeper organisation, or a loop, stops here. */
export const MAX_CHAIN_DEPTH = 25;
/** API-341's bound, and the most a picker shows. */
export const PEOPLE_LIMIT = 50;

/** SQL: person `p` is active. */
export const activePerson = (p: string): string => `${p}.status IN ('active','on_notice') AND ${p}.suspended = 0`;

const LINE = primaryLine('rl');

/** A SELECT of `manager_id, depth` for everyone above `:p`, nearest first (binds `:p` and `:today`). */
export const CHAIN_UP_SQL = `WITH RECURSIVE up (manager_id, depth) AS (
    SELECT rl.manager_person_id, 1 FROM reporting_line rl WHERE rl.person_id = :p AND ${LINE}
    UNION
    SELECT rl.manager_person_id, up.depth + 1 FROM up JOIN reporting_line rl ON rl.person_id = up.manager_id AND ${LINE}
     WHERE up.depth < ${MAX_CHAIN_DEPTH}
  )
  SELECT manager_id, MIN(depth) AS depth FROM up WHERE manager_id <> :p GROUP BY manager_id`;

/** A SELECT of `person_id, depth` for every active person below `:m`, nearest first. */
const CHAIN_DOWN = `WITH RECURSIVE down (person_id, depth) AS (
    SELECT rl.person_id, 1 FROM reporting_line rl WHERE rl.manager_person_id = :m AND ${LINE}
    UNION
    SELECT rl.person_id, down.depth + 1 FROM down JOIN reporting_line rl ON rl.manager_person_id = down.person_id AND ${LINE}
     WHERE down.depth < ${MAX_CHAIN_DEPTH}
  )
  SELECT d.person_id, MIN(d.depth) AS depth FROM down d JOIN person p ON p.id = d.person_id
   WHERE d.person_id <> :m AND ${activePerson('p')} GROUP BY d.person_id`;

/**
 * SQL for use inside a module's own statement: a subquery of the ids of every active person below `:me`, at any
 * depth, on `:today`. Bind both: `WHERE o.owner_person_id IN ${REPORTS_OF_ME_SQL}` with `{ me, today }`.
 */
export const REPORTS_OF_ME_SQL = `(SELECT person_id FROM (${CHAIN_DOWN.replaceAll(':m', ':me')}))`;

/** The people above `personId`, nearest first: their manager, their manager's manager, and so on. */
export async function managerChain(ctx: WsContext, personId: string): Promise<string[]> {
  const rows = await wsAll<{ manager_id: string }>(ctx, `${CHAIN_UP_SQL} ORDER BY depth, manager_id`, { p: personId, today: ctx.today });
  return rows.map((r) => r.manager_id);
}

/** `personId`'s current primary manager, or null at the top. */
export async function managerOf(ctx: WsContext, personId: string): Promise<string | null> {
  const row = await wsFirst<{ manager_person_id: string }>(
    ctx,
    `SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = :p AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1`,
    { p: personId, today: ctx.today },
  );
  return row?.manager_person_id ?? null;
}

/** The active people whose primary manager is `managerId`, by name. */
export async function directReports(ctx: WsContext, managerId: string): Promise<string[]> {
  const rows = await wsAll<{ person_id: string }>(
    ctx,
    `SELECT rl.person_id FROM reporting_line rl JOIN person p ON p.id = rl.person_id
      WHERE rl.manager_person_id = :m AND ${LINE} AND ${activePerson('p')} ORDER BY p.display_name, p.id`,
    { m: managerId, today: ctx.today },
  );
  return rows.map((r) => r.person_id);
}

/** Every active person below `managerId`, at any depth, nearest first. */
export async function allReports(ctx: WsContext, managerId: string): Promise<string[]> {
  const rows = await wsAll<{ person_id: string }>(ctx, `${CHAIN_DOWN} ORDER BY depth, d.person_id`, { m: managerId, today: ctx.today });
  return rows.map((r) => r.person_id);
}

/**
 * Which of `personIds` the signed-in person manages, directly or up the chain: `isManagerOf(me, id)` for each, in one query (a list of
 * rows asks it for every owner at once). Like `isManagerOf` it does not look at whether the person is active.
 */
export async function managedAmong(ctx: WsContext, personIds: readonly string[]): Promise<ReadonlySet<string>> {
  const wanted = new Set(personIds);
  wanted.delete(ctx.actor.personId);
  if (wanted.size === 0) return new Set();
  const rows = await wsAll<{ person_id: string }>(
    ctx,
    `WITH RECURSIVE down (person_id, depth) AS (
       SELECT rl.person_id, 1 FROM reporting_line rl WHERE rl.manager_person_id = :me AND ${LINE}
       UNION
       SELECT rl.person_id, down.depth + 1 FROM down JOIN reporting_line rl ON rl.manager_person_id = down.person_id AND ${LINE}
        WHERE down.depth < ${MAX_CHAIN_DEPTH}
     )
     SELECT DISTINCT person_id FROM down`,
    { me: ctx.actor.personId, today: ctx.today },
  );
  return new Set(rows.map((row) => row.person_id).filter((id) => wanted.has(id)));
}

/** Whether `personId`'s reporting line leads to `managerId`, directly or up the chain. Nobody manages themself. */
export async function isManagerOf(ctx: WsContext, managerId: string, personId: string): Promise<boolean> {
  if (managerId === personId) return false;
  const row = await wsFirst<{ hit: number }>(ctx, `SELECT 1 AS hit FROM (${CHAIN_UP_SQL}) WHERE manager_id = :m LIMIT 1`, {
    p: personId,
    m: managerId,
    today: ctx.today,
  });
  return row !== null;
}

/**
 * Whether `personId` holds the hr_admin role today. For the signed-in person use `ctx.actor.isAdmin`, which costs
 * no query; this is for anyone else.
 */
export async function isAdmin(ctx: WsContext, personId: string): Promise<boolean> {
  const row = await wsFirst<{ hit: number }>(
    ctx,
    `SELECT 1 AS hit FROM role_grant g
      WHERE g.person_id = :p AND g.role = 'hr_admin' AND g.state = 'active'
        AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today) LIMIT 1`,
    { p: personId, today: ctx.today },
  );
  return row !== null;
}

/** What the signed-in person is to `subjectPersonId`. `any` is false when they have no basis to know of their things. */
export interface WsRelation {
  readonly self: boolean;
  /** Their manager, directly or up the chain. */
  readonly manager: boolean;
  readonly admin: boolean;
  readonly any: boolean;
}

/** The signed-in person's basis towards `subjectPersonId`: one query, none for oneself. */
export async function relationTo(ctx: WsContext, subjectPersonId: string): Promise<WsRelation> {
  const self = subjectPersonId === ctx.actor.personId;
  const manager = self ? false : await isManagerOf(ctx, ctx.actor.personId, subjectPersonId);
  const admin = ctx.actor.isAdmin;
  return { self, manager, admin, any: self || manager || admin };
}

const PERSON_COLUMNS = `p.id, p.display_name, p.designation, u.id AS department_id, u.name AS department_name`;
const PERSON_FROM = `person p LEFT JOIN org_unit u ON u.id = p.department_id`;

interface PersonRow {
  readonly id: string;
  readonly display_name: string;
  readonly designation: string | null;
  readonly department_id: string | null;
  readonly department_name: string | null;
}

/** A row selected with `PERSON_COLUMNS` as the contract's WsPerson. */
export function toPerson(row: WsRow): WsPerson {
  const r = row as unknown as PersonRow;
  return {
    id: r.id,
    displayName: r.display_name,
    designation: r.designation,
    department: r.department_id === null || r.department_name === null ? null : { id: r.department_id, name: r.department_name },
  };
}

/** `personId`'s department, or null when they have none. */
export async function departmentOf(ctx: WsContext, personId: string): Promise<{ id: string; name: string } | null> {
  const row = await wsFirst<{ id: string; name: string }>(ctx, `SELECT u.id, u.name FROM person p JOIN org_unit u ON u.id = p.department_id WHERE p.id = :p`, {
    p: personId,
  });
  return row === null ? null : { id: row.id, name: row.name };
}

/** A statement for the people with these ids (active or not), for a module's own read batch; map its rows with `toPerson`. */
export function peopleStmt(ctx: WsContext, ids: readonly string[]): Stmt {
  return prepare(ctx.db, `SELECT ${PERSON_COLUMNS} FROM ${PERSON_FROM} WHERE p.id IN (SELECT value FROM json_each(:ids))`, {
    ids: JSON.stringify([...new Set(ids)]),
  });
}

/** The people with these ids, by id: for the names beside a list's rows. Unknown ids are simply absent. */
export async function peopleByIds(ctx: WsContext, ids: readonly string[]): Promise<Map<string, WsPerson>> {
  if (ids.length === 0) return new Map();
  const [rows] = await wsRead(ctx, [peopleStmt(ctx, ids)]);
  return new Map((rows ?? []).map((r) => [String(r.id), toPerson(r)]));
}

/** One person as a card, active or not, or null when there is no such person. */
export async function personById(ctx: WsContext, id: string): Promise<WsPerson | null> {
  return (await peopleByIds(ctx, [id])).get(id) ?? null;
}

/** Whether `id` is an active person: the check before making someone an owner, a participant or a reviewer. */
export async function isActivePerson(ctx: WsContext, id: string): Promise<boolean> {
  return (await wsFirst<{ hit: number }>(ctx, `SELECT 1 AS hit FROM person p WHERE p.id = :id AND ${activePerson('p')}`, { id })) !== null;
}

/** LIKE's wildcards and the escape character itself, escaped for `ESCAPE '\'`. */
const likeLiteral = (text: string): string => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

/**
 * A statement for active people by name. `q` matches the start of any word of the name, or the start of the email. A
 * personal address is matched for HR admins only: to anyone else, whether a card matches would spell it out letter by letter.
 */
export function activePeopleStmt(ctx: WsContext, options: { readonly q?: string | undefined; readonly limit?: number } = {}): Stmt {
  const q = (options.q ?? '').trim();
  const limit = Math.max(1, Math.min(options.limit ?? PEOPLE_LIMIT, 500));
  const domains = q === '' || ctx.actor.isAdmin ? null : JSON.stringify(allowedDomains(ctx.env));
  const email = `p.work_email LIKE :starts ESCAPE '\\'${domains === null ? '' : ` AND ${onCompanyDomain('p.work_email')}`}`;
  const match = q === '' ? '' : ` AND (p.display_name LIKE :starts ESCAPE '\\' OR p.display_name LIKE :word ESCAPE '\\' OR (${email}))`;
  const params = q === '' ? { limit } : { limit, starts: `${likeLiteral(q)}%`, word: `% ${likeLiteral(q)}%`, ...(domains === null ? {} : { domains }) };
  return prepare(ctx.db, `SELECT ${PERSON_COLUMNS} FROM ${PERSON_FROM} WHERE ${activePerson('p')}${match} ORDER BY p.display_name, p.id LIMIT :limit`, params);
}

/** Active people by name, at most `limit` (50 unless given, never more than 500). */
export async function activePeople(ctx: WsContext, options: { readonly q?: string | undefined; readonly limit?: number } = {}): Promise<WsPerson[]> {
  const [rows] = await wsRead(ctx, [activePeopleStmt(ctx, options)]);
  return (rows ?? []).map(toPerson);
}

/** Statements for API-340, for one read batch: the person, their manager, and their direct reports, as cards. */
export function orgMeStmts(ctx: WsContext, personId: string): [Stmt, Stmt, Stmt] {
  const params = { p: personId, today: ctx.today };
  return [
    prepare(ctx.db, `SELECT ${PERSON_COLUMNS} FROM ${PERSON_FROM} WHERE p.id = :p`, { p: personId }),
    prepare(
      ctx.db,
      `SELECT ${PERSON_COLUMNS} FROM reporting_line rl JOIN person p ON p.id = rl.manager_person_id LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE rl.person_id = :p AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1`,
      params,
    ),
    prepare(
      ctx.db,
      `SELECT ${PERSON_COLUMNS} FROM reporting_line rl JOIN person p ON p.id = rl.person_id LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE rl.manager_person_id = :p AND ${LINE} AND ${activePerson('p')} ORDER BY p.display_name, p.id LIMIT 500`,
      params,
    ),
  ];
}
