// Department-level configurable position definitions (API-394 to API-396).
import type { PilotPosition, PilotPositionMetadata } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { activePerson, audit, forbidden, invalid, notFound, prepare, type Stmt, wsAll, wsFirst, type WsRow, wsWrite, type WsContext, type WsGuard } from '@pms/workspace';
import { mapPositionRow } from './tree.ts';

function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
}

/** In the write's transaction: no other live position of the department has this name (case aside), whoever wrote first wins. */
const nameFreeGuard = (departmentId: string, name: string, exceptId: string | null): WsGuard => ({
  ok: `NOT EXISTS (SELECT 1 FROM pilot_position gp WHERE gp.department_id = :gPosDept AND gp.archived = 0 AND lower(gp.name) = lower(:gPosName) AND gp.id <> :gPosExcept)`,
  params: { gPosDept: departmentId, gPosName: name, gPosExcept: exceptId ?? '' },
  error: () => invalid(['name'], 'position_name_taken'),
});

function posReadStmt(ctx: WsContext, id: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT pp.id, pp.department_id, pp.name, pp.tier, pp.description, pp.metadata_json, pp.archived, pp.version,
            (SELECT COUNT(*) FROM pilot_position_assignment pa JOIN person p ON p.id = pa.person_id
              WHERE pa.position_id = pp.id AND ${activePerson('p')}) AS assigned_count
       FROM pilot_position pp WHERE pp.id = :id`,
    { id },
  );
}

export async function listPositions(ctx: WsContext, departmentId: string, includeArchived: boolean): Promise<{ items: PilotPosition[] }> {
  requireAdmin(ctx);
  const rows = await wsAll<WsRow>(
    ctx,
    `SELECT pp.id, pp.department_id, pp.name, pp.tier, pp.description, pp.metadata_json, pp.archived, pp.version,
            (SELECT COUNT(*) FROM pilot_position_assignment pa JOIN person p ON p.id = pa.person_id
              WHERE pa.position_id = pp.id AND ${activePerson('p')}) AS assigned_count
       FROM pilot_position pp
      WHERE pp.department_id = :dept${includeArchived ? '' : ' AND pp.archived = 0'}
      ORDER BY pp.archived, pp.tier, pp.name, pp.id`,
    { dept: departmentId },
  );
  return { items: rows.map(mapPositionRow) };
}

export async function createPosition(
  ctx: WsContext,
  body: { departmentId: string; name: string; tier: number; description?: string | null | undefined; metadata?: PilotPositionMetadata | undefined },
): Promise<{ position: PilotPosition }> {
  requireAdmin(ctx);
  const dept = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id: body.departmentId });
  if (dept === null) throw notFound('department_unknown');
  const dup = await wsFirst(
    ctx,
    `SELECT 1 AS hit FROM pilot_position WHERE department_id = :dept AND archived = 0 AND lower(name) = lower(:name) LIMIT 1`,
    { dept: body.departmentId, name: body.name },
  );
  if (dup !== null) throw invalid(['name'], 'position_name_taken');

  const id = uuid();
  const [read] = await wsWrite(
    ctx,
    [
      prepare(
        ctx.db,
        `INSERT INTO pilot_position (id, department_id, name, tier, description, metadata_json, archived, created_at, updated_at, version)
         VALUES (:id, :dept, :name, :tier, :desc, :meta, 0, :now, :now, 1)`,
        {
          id,
          dept: body.departmentId,
          name: body.name,
          tier: body.tier,
          desc: body.description ?? null,
          meta: JSON.stringify(body.metadata ?? {}),
          now: ctx.now,
        },
      ),
    ],
    {
      audit: audit(ctx, { action: 'pilot.org.position.write', resource: 'pilot_position', ids: [id], basis: 'admin', fields: ['create', 'name', 'tier'] }),
      reads: [posReadStmt(ctx, id)],
      guards: [nameFreeGuard(body.departmentId, body.name, null)],
    },
  );
  const row = read?.[0];
  if (row === undefined) throw notFound('position_unknown');
  return { position: mapPositionRow(row) };
}

export async function updatePosition(
  ctx: WsContext,
  id: string,
  body: {
    name?: string | undefined;
    tier?: number | undefined;
    description?: string | null | undefined;
    metadata?: PilotPositionMetadata | undefined;
    archived?: boolean | undefined;
    version: number;
  },
): Promise<{ position: PilotPosition }> {
  requireAdmin(ctx);
  const existing = await wsFirst<{ id: string; department_id: string; name: string; version: number; archived: number }>(
    ctx,
    `SELECT id, department_id, name, version, archived FROM pilot_position WHERE id = :id`,
    { id },
  );
  if (existing === null) throw notFound('position_unknown');
  if (existing.version !== body.version) throw new AppError('CONFLICT_STALE', { reason: 'version_mismatch' });

  const sets: string[] = [];
  const binds: Record<string, string | number | null> = { id, version: body.version, now: ctx.now };
  const fields: string[] = [];
  const guards: WsGuard[] = [
    // a rival who saved first has moved the version on: this save is stale, not silently empty
    {
      ok: `EXISTS (SELECT 1 FROM pilot_position gv WHERE gv.id = :gPosId AND gv.version = :gPosVersion)`,
      params: { gPosId: id, gPosVersion: body.version },
      error: () => new AppError('CONFLICT_STALE', { reason: 'version_mismatch' }),
    },
  ];
  // the name that will be live after this save, if it is not the current one or the position comes back from the archive
  const liveName = body.name ?? existing.name;
  const wakes = body.archived === false && existing.archived === 1;

  if (wakes && (body.name === undefined || body.name === existing.name)) {
    const dup = await wsFirst(
      ctx,
      `SELECT 1 AS hit FROM pilot_position WHERE department_id = :dept AND archived = 0 AND lower(name) = lower(:name) AND id <> :id LIMIT 1`,
      { dept: existing.department_id, name: liveName, id },
    );
    if (dup !== null) throw invalid(['name'], 'position_name_taken');
    guards.push(nameFreeGuard(existing.department_id, liveName, id));
  }
  if (body.name !== undefined && body.name !== existing.name) {
    const dup = await wsFirst(
      ctx,
      `SELECT 1 AS hit FROM pilot_position WHERE department_id = :dept AND archived = 0 AND lower(name) = lower(:name) AND id <> :id LIMIT 1`,
      { dept: existing.department_id, name: body.name, id },
    );
    if (dup !== null) throw invalid(['name'], 'position_name_taken');
    guards.push(nameFreeGuard(existing.department_id, body.name, id));
    sets.push('name = :name');
    binds.name = body.name;
    fields.push('name');
  }
  if (body.tier !== undefined) {
    sets.push('tier = :tier');
    binds.tier = body.tier;
    fields.push('tier');
  }
  if (body.description !== undefined) {
    sets.push('description = :desc');
    binds.desc = body.description;
    fields.push('description');
  }
  if (body.metadata !== undefined) {
    sets.push('metadata_json = :meta');
    binds.meta = JSON.stringify(body.metadata);
    fields.push('metadata');
  }
  if (body.archived !== undefined) {
    sets.push('archived = :archived');
    binds.archived = body.archived ? 1 : 0;
    fields.push('archived');
  }
  if (fields.length === 0) {
    const row = await wsFirst<WsRow>(
      ctx,
      `SELECT pp.id, pp.department_id, pp.name, pp.tier, pp.description, pp.metadata_json, pp.archived, pp.version,
              (SELECT COUNT(*) FROM pilot_position_assignment pa JOIN person p ON p.id = pa.person_id
                WHERE pa.position_id = pp.id AND ${activePerson('p')}) AS assigned_count
         FROM pilot_position pp WHERE pp.id = :id`,
      { id },
    );
    if (row === null) throw notFound('position_unknown');
    return { position: mapPositionRow(row) };
  }

  const [read] = await wsWrite(
    ctx,
    [prepare(ctx.db, `UPDATE pilot_position SET ${sets.join(', ')}, updated_at = :now, version = version + 1 WHERE id = :id AND version = :version`, binds)],
    {
      audit: audit(ctx, { action: 'pilot.org.position.write', resource: 'pilot_position', ids: [id], basis: 'admin', fields }),
      reads: [posReadStmt(ctx, id)],
      guards,
    },
  );
  const row = read?.[0];
  if (row === undefined) throw notFound('position_unknown');
  return { position: mapPositionRow(row) };
}
