// The people admin's departments: create, rename, move under another department, and set the head. Admin only.
//
// A department needs a parent unit (`org_unit_parent`), and a database that production starts with has none: the first
// department creates the company unit it sits under. "Top level" in the screens means directly under that unit.
//
// A head is a row of `org_unit_head`: the open one ends when the head changes (the day before is not representable, so a
// head named today and replaced today is removed, as a same-day assignment is in person.ts).
import type { WS_PEOPLE_ENDPOINTS, WsPeopleDepartmentWritten } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { primaryLine } from '@pms/policy';
import { activePerson, audit, isActivePerson, notFound, prepare, type Stmt, wsAll, wsFirst, wsRead, wsWrite, type WsContext, type WsGuard, type WsInput } from '../core/index.ts';
import { isPilot, noPinnedManagerGuard, pinnedManagerSql, podLineOverrideStmts } from './overrides.ts';
import { managerStmts } from './person.ts';
import { noLoopGuard as managerLoopGuard, stillActiveGuard } from './slash.ts';
import { departmentsStmt, toDepartment } from './read.ts';
import { refusal, requireAdmin } from './rules.ts';

type AddBody = WsInput<(typeof WS_PEOPLE_ENDPOINTS)['API-311']>['body'];
type UpdateBody = WsInput<(typeof WS_PEOPLE_ENDPOINTS)['API-312']>['body'];

/** What the company unit is called when the first department makes it. */
export const COMPANY_UNIT_NAME = 'Company';

const COMPANY_ID = `(SELECT id FROM org_unit WHERE kind = 'company' ORDER BY created_at, id LIMIT 1)`;

const ensureCompany = (ctx: WsContext): Stmt =>
  prepare(
    ctx.db,
    `INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at)
     SELECT :id, 'company', :name, NULL, 'app', :now, :now WHERE NOT EXISTS (SELECT 1 FROM org_unit WHERE kind = 'company')`,
    { id: uuid(), name: COMPANY_UNIT_NAME, now: ctx.now },
  );

/** Whether another department already has this name (case aside). */
async function nameTaken(ctx: WsContext, name: string, exceptId: string | null): Promise<boolean> {
  const found = await wsFirst<{ hit: number }>(
    ctx,
    `SELECT 1 AS hit FROM org_unit WHERE kind = 'department' AND archived = 0 AND lower(name) = lower(:name) AND id <> :except LIMIT 1`,
    { name, except: exceptId ?? '' },
  );
  return found !== null;
}

/**
 * Guards of the write: the answers above are given early, from a read; these hold the write to the same rules in its own
 * transaction, so two admins at the same moment cannot both take a name or close a loop.
 */
const nameFreeGuard = (name: string, exceptId: string | null): WsGuard => ({
  ok: `NOT EXISTS (SELECT 1 FROM org_unit WHERE kind = 'department' AND archived = 0 AND lower(name) = lower(:gName) AND id <> :gNameExcept)`,
  params: { gName: name, gNameExcept: exceptId ?? '' },
  error: () => refusal('department_name_taken'),
});

const noLoopGuard = (parentId: string, unitId: string): WsGuard => ({
  ok: `NOT EXISTS (
    WITH RECURSIVE up (id, depth) AS (
      SELECT :gParent, 0
      UNION ALL
      SELECT u.parent_id, up.depth + 1 FROM org_unit u JOIN up ON u.id = up.id WHERE u.parent_id IS NOT NULL AND up.depth < 25
    ) SELECT 1 FROM up WHERE id = :gUnit)`,
  params: { gParent: parentId, gUnit: unitId },
  error: () => refusal('parent_cycle'),
});

async function parentIsDepartment(ctx: WsContext, id: string): Promise<boolean> {
  return (await wsFirst(ctx, `SELECT 1 AS hit FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id })) !== null;
}

/** Whether `candidate`'s own parents lead to `unitId`: moving `unitId` under it would make a loop. */
async function leadsTo(ctx: WsContext, candidate: string, unitId: string): Promise<boolean> {
  const found = await wsFirst(
    ctx,
    `WITH RECURSIVE up (id, depth) AS (
       SELECT :candidate, 0
       UNION ALL
       SELECT u.parent_id, up.depth + 1 FROM org_unit u JOIN up ON u.id = up.id WHERE u.parent_id IS NOT NULL AND up.depth < 25
     ) SELECT 1 AS hit FROM up WHERE id = :unit LIMIT 1`,
    { candidate, unit: unitId },
  );
  return found !== null;
}

/** The statements that make `headId` the unit's head from today: the open head ends (or goes, when it began today). */
function headStmts(ctx: WsContext, unitId: string, headId: string | null): Stmt[] {
  const stmts: Stmt[] = [
    prepare(ctx.db, `UPDATE org_unit_head SET valid_to = :today WHERE org_unit_id = :u AND valid_to IS NULL AND valid_from < :today`, { u: unitId, today: ctx.today }),
    prepare(ctx.db, `DELETE FROM org_unit_head WHERE org_unit_id = :u AND valid_to IS NULL AND valid_from >= :today`, { u: unitId, today: ctx.today }),
  ];
  if (headId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at)
         VALUES (:id, :u, :h, :today, NULL, 'hr', :now)`,
        { id: uuid(), u: unitId, h: headId, today: ctx.today, now: ctx.now },
      ),
    );
  }
  return stmts;
}

export async function addDepartment(ctx: WsContext, body: AddBody): Promise<WsPeopleDepartmentWritten> {
  requireAdmin(ctx);
  if (await nameTaken(ctx, body.name, null)) throw refusal('department_name_taken');
  const parentId = body.parentId ?? null;
  if (parentId !== null && !(await parentIsDepartment(ctx, parentId))) throw refusal('parent_not_found');
  const headId = body.headPersonId ?? null;
  if (headId !== null && !(await isActivePerson(ctx, headId))) throw refusal('head_not_found');

  const id = uuid();
  const [read] = await wsWrite(
    ctx,
    [
      ensureCompany(ctx),
      prepare(
        ctx.db,
        `INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at)
         VALUES (:id, 'department', :name, COALESCE(:parent, ${COMPANY_ID}), 'app', :now, :now)`,
        { id, name: body.name, parent: parentId, now: ctx.now },
      ),
      ...(headId === null ? [] : headStmts(ctx, id, headId)),
    ],
    {
      audit: audit(ctx, { action: 'workspace.setting', resource: 'org_unit', ids: [id], basis: 'admin', fields: ['name', ...(parentId === null ? [] : ['parent']), ...(headId === null ? [] : ['head'])] }),
      reads: [departmentsStmt(ctx, id)],
      guards: [nameFreeGuard(body.name, null)],
    },
  );
  const row = read?.[0];
  if (row === undefined) throw notFound('department_unknown');
  return { department: toDepartment(row, true) };
}

export async function updateDepartment(ctx: WsContext, id: string, body: UpdateBody): Promise<WsPeopleDepartmentWritten> {
  requireAdmin(ctx);
  const [existing] = await wsRead(ctx, [departmentsStmt(ctx, id)]);
  const row = existing?.[0];
  if (row === undefined) throw notFound('department_unknown');
  const current = toDepartment(row, true);

  const sets: string[] = [];
  const binds: Record<string, string | null> = { id, now: ctx.now };
  const fields: string[] = [];
  const changes: Stmt[] = [];
  const guards: WsGuard[] = [];

  if (body.name !== undefined && body.name !== current.name) {
    if (await nameTaken(ctx, body.name, id)) throw refusal('department_name_taken');
    guards.push(nameFreeGuard(body.name, id));
    sets.push('name = :name');
    binds.name = body.name;
    fields.push('name');
  }
  if (body.parentId !== undefined && body.parentId !== (current.parent?.id ?? null)) {
    if (body.parentId !== null) {
      if (body.parentId === id || (await leadsTo(ctx, body.parentId, id))) throw refusal('parent_cycle');
      if (!(await parentIsDepartment(ctx, body.parentId))) throw refusal('parent_not_found');
      guards.push(noLoopGuard(body.parentId, id));
      sets.push('parent_id = :parent');
      binds.parent = body.parentId;
    } else {
      changes.push(ensureCompany(ctx));
      sets.push(`parent_id = ${COMPANY_ID}`);
    }
    fields.push('parent');
  }
  const headChanged = body.headPersonId !== undefined && body.headPersonId !== (current.head?.id ?? null);
  if (headChanged) {
    if (body.headPersonId !== null && body.headPersonId !== undefined && !(await isActivePerson(ctx, body.headPersonId))) throw refusal('head_not_found');
    fields.push('head');
  }
  if (fields.length === 0) return { department: current };

  if (sets.length > 0) changes.push(prepare(ctx.db, `UPDATE org_unit SET ${sets.join(', ')}, updated_at = :now, version = version + 1 WHERE id = :id`, binds));
  if (headChanged) changes.push(...headStmts(ctx, id, body.headPersonId ?? null));
  // The pilot: a new head picks up the department's unassigned people (those a slashed head left without a manager), unless an
  // admin pinned their manager by hand, and never someone above the head (a loop).
  const attached: string[] = [];
  const newHead = body.headPersonId ?? null;
  if (headChanged && newHead !== null && isPilot(ctx)) {
    const rows = await wsAll<{ id: string }>(
      ctx,
      `SELECT p.id FROM person p
        WHERE p.department_id = :dept AND ${activePerson('p')} AND p.id <> :head
          AND NOT EXISTS (SELECT 1 FROM reporting_line rl JOIN person m ON m.id = rl.manager_person_id
                           WHERE rl.person_id = p.id AND ${primaryLine('rl')} AND ${activePerson('m')})
          AND NOT ${pinnedManagerSql('p.id')}
          AND p.id NOT IN (SELECT ancestor_id FROM org_ancestor WHERE descendant_id = :head)
        ORDER BY p.id`,
      { dept: id, head: newHead, today: ctx.today },
    );
    for (const r of rows) {
      attached.push(r.id);
      changes.push(...managerStmts(ctx, r.id, newHead));
    }
    if (attached.length > 0) {
      // K1: the tree placed them, so Keka's manager no longer wins for them
      changes.push(...podLineOverrideStmts(ctx, attached));
      guards.push(
        stillActiveGuard('Head', newHead),
        managerLoopGuard(ctx, 'Head', newHead, attached),
        // ORG-4: tested again in the write: nobody was pinned by hand, or given an active manager, since the read
        noPinnedManagerGuard('Att', attached),
        {
          ok: `NOT EXISTS (SELECT 1 FROM json_each(:gAttIds) j JOIN reporting_line rl ON rl.person_id = j.value AND ${primaryLine('rl')}
                            JOIN person m ON m.id = rl.manager_person_id WHERE ${activePerson('m')})`,
          params: { gAttIds: JSON.stringify(attached), today: ctx.today },
          error: () => new AppError('CONFLICT_STALE', { reason: 'manager_changed' }),
        },
      );
    }
  }
  const [read] = await wsWrite(ctx, changes, {
    audit: audit(ctx, { action: 'workspace.setting', resource: 'org_unit', ids: [id, ...attached].slice(0, 100), basis: 'admin', fields: [...fields, ...(attached.length > 0 ? ['reports'] : [])] }),
    reads: [departmentsStmt(ctx, id)],
    guards,
  });
  const changed = read?.[0];
  if (changed === undefined) throw notFound('department_unknown');
  return { department: toDepartment(changed, true) };
}
