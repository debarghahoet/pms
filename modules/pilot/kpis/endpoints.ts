// KPIs and their monthly entries (API-370 to API-377; paths under /api/v1/pilot; contracts in packages/contracts/api/pilot.ts).
// - Who sees a person's KPIs: the person, their manager chain and admins. Anyone else: NOT_FOUND, as for an id that doesn't exist.
// - Who creates: the person (an own KPI, no approval) or their direct manager (an assigned one). Nobody else, admins included.
// - Who edits, closes, reopens or deletes: the creator side. An assigned KPI: the person's current direct manager. An own one: the person.
//   A delete is allowed only while no month has an entry; closing keeps the history.
// - Months: the current and the previous (IST) may be written (decision P5). The person writes a note and a level; the direct manager
//   rates with a level and a comment (decision P4: assigned and own KPIs alike). Either may go first, and both can be edited in the window.
// - The person sees the rating at once (decision P6). Nothing is a number on screen: the contracts give labels.
// Every update sets `version = version + 1` (db/schema/pilot.ts), and an update names the version it was based on.
import { PILOT_KPI_ENDPOINTS, type PilotKpiUpdateBody } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import {
  audit,
  CHANGED,
  conflict,
  directReports,
  endpoint,
  forbidden,
  isActivePerson,
  notFound,
  peopleStmt,
  prepare,
  seal,
  toPerson,
  type WsContext,
  wsFirst,
  wsRead,
  type WsRoute,
  wsWrite,
} from '@pms/workspace';
import { accessTo, type KpiAccess, requireAccess } from './access.ts';
import { buildView, descriptionAt, type KpiHead, KPIS_PER_PERSON, noteAt, ratingAt } from './model.ts';
import { monthMadeIn, windowOn } from './months.ts';

const stale = (reason: string): AppError => new AppError('CONFLICT_STALE', { reason });

/** A KPI the signed-in person may know of, with what they are to its person; NOT_FOUND for an unknown KPI and for no basis alike. */
async function loadKpi(ctx: WsContext, id: string): Promise<{ kpi: KpiHead; access: KpiAccess }> {
  const kpi = await wsFirst<KpiHead>(ctx, 'SELECT id, person_id, origin, state, title, description_ct, created_at, version FROM pilot_kpi WHERE id = :id', { id });
  if (kpi === null) throw notFound('kpi_unknown');
  const access = await accessTo(ctx, kpi.person_id);
  if (access === null) throw notFound('kpi_unknown');
  return { kpi, access };
}

/** The creator side: an assigned KPI's person's direct manager, or an own KPI's person. */
const mayEdit = (kpi: KpiHead, access: KpiAccess): boolean => (kpi.origin === 'assigned' ? access.direct : access.self);

/** The month's window (current or previous), and not before the KPI was made: otherwise WINDOW_CLOSED. */
function checkMonth(ctx: WsContext, kpi: KpiHead, month: string): void {
  const { current, previous } = windowOn(ctx.today);
  if (month !== current && month !== previous) throw new AppError('WINDOW_CLOSED', { reason: 'kpi_month_closed' });
  if (month < monthMadeIn(kpi.created_at)) throw new AppError('WINDOW_CLOSED', { reason: 'kpi_month_before_kpi' });
}

const KPI_STILL_ACTIVE = { ok: `EXISTS (SELECT 1 FROM pilot_kpi WHERE id = :gk AND state = 'active')`, error: () => conflict('kpi_closed') } as const;

export const kpisEndpoints: readonly WsRoute[] = [
  // API-370: my KPIs.
  endpoint(PILOT_KPI_ENDPOINTS['API-370'], async (ctx) => buildView(ctx, ctx.actor.personId, { self: true, direct: false, sees: true }), { content: true }),

  // API-371: someone's KPIs, for the person, their manager chain and admins.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-371'],
    async (ctx, { params }) => {
      const access = await requireAccess(ctx, params.personId);
      return buildView(ctx, params.personId, access);
    },
    { content: true },
  ),

  // API-372: a new KPI, for oneself (own) or for a direct report (assigned).
  endpoint(
    PILOT_KPI_ENDPOINTS['API-372'],
    async (ctx, { body }) => {
      const access = await requireAccess(ctx, body.personId);
      if (!access.self && !access.direct) throw forbidden('kpi_not_direct_manager'); // may see them (a chain manager or an admin), may not assign
      if (!access.self && !(await isActivePerson(ctx, body.personId))) throw notFound('kpi_person_inactive');
      const id = uuid();
      const origin = access.self ? 'own' : 'assigned';
      const description = body.description === undefined || body.description === '' ? null : await seal(ctx, body.description, descriptionAt(id));
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO pilot_kpi (id, person_id, origin, created_by, title, description_ct, state, closed_at, created_at, updated_at)
             VALUES (:id, :person, :origin, :me, :title, :description, 'active', NULL, :at, :at)`,
            { id, person: body.personId, origin, me: ctx.actor.personId, title: body.title, description, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi.write', resource: 'pilot_kpi', ids: [id], subjectPersonId: body.personId, basis: access.self ? 'self' : 'manager', fields: ['create'] }),
          guards: [{ ok: `(SELECT COUNT(*) FROM pilot_kpi WHERE person_id = :gp) < ${KPIS_PER_PERSON}`, params: { gp: body.personId }, error: () => conflict('kpi_limit') }],
        },
      );
      return { id, version: 1 };
    },
    { content: true },
  ),

  // API-373: change the title or description, or close or reopen, on the version the caller saw.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-373'],
    async (ctx, { params, body }) => {
      const { kpi, access } = await loadKpi(ctx, params.id);
      if (!mayEdit(kpi, access)) throw forbidden('kpi_not_creator_side');
      if (kpi.version !== body.version) throw stale('kpi_version');
      const change = body as PilotKpiUpdateBody;
      const title = change.title ?? kpi.title;
      const description = change.description === undefined ? kpi.description_ct : change.description === '' ? null : await seal(ctx, change.description, descriptionAt(kpi.id));
      const state = change.state ?? kpi.state;
      const closedAt = state === 'closed' ? (kpi.state === 'closed' ? 'keep' : ctx.now) : null;
      const fields = [...(change.title === undefined ? [] : ['title']), ...(change.description === undefined ? [] : ['description']), ...(change.state === undefined ? [] : ['state'])];
      const [read] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE pilot_kpi SET title = :title, description_ct = :description, state = :state,
                    closed_at = CASE WHEN :closed = 'keep' THEN closed_at ELSE :closed END, updated_at = :at, version = version + 1
              WHERE id = :id AND version = :v`,
            { id: kpi.id, v: kpi.version, title, description, state, closed: closedAt, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi.write', resource: 'pilot_kpi', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: access.self ? 'self' : 'manager', fields }, CHANGED),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi WHERE id = :id', { id: kpi.id })],
          guards: [{ ok: 'EXISTS (SELECT 1 FROM pilot_kpi WHERE id = :gk AND version = :gv)', params: { gk: kpi.id, gv: kpi.version }, error: () => stale('kpi_version') }],
        },
      );
      return { id: kpi.id, version: Number(read?.[0]?.version ?? kpi.version + 1) };
    },
    { content: true },
  ),

  // API-374: delete a KPI that has no entries yet.
  endpoint(PILOT_KPI_ENDPOINTS['API-374'], async (ctx, { params }) => {
    const { kpi, access } = await loadKpi(ctx, params.id);
    if (!mayEdit(kpi, access)) throw forbidden('kpi_not_creator_side');
    await wsWrite(ctx, [prepare(ctx.db, 'DELETE FROM pilot_kpi WHERE id = :id', { id: kpi.id })], {
      audit: audit(ctx, { action: 'pilot.kpi.write', resource: 'pilot_kpi', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: access.self ? 'self' : 'manager', fields: ['delete'] }, CHANGED),
      guards: [{ ok: 'NOT EXISTS (SELECT 1 FROM pilot_kpi_month WHERE kpi_id = :gk)', params: { gk: kpi.id }, error: () => conflict('kpi_has_entries') }],
    });
    return { id: kpi.id };
  }),

  // API-375: the person's note and how they think they did, for a month in the window.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-375'],
    async (ctx, { params, body }) => {
      const { kpi, access } = await loadKpi(ctx, params.id);
      if (!access.self) throw forbidden('kpi_note_not_person'); // a manager or an admin may see it; only the person writes their note
      if (kpi.state === 'closed') throw conflict('kpi_closed');
      checkMonth(ctx, kpi, params.month);
      const sealed = await seal(ctx, body.comment, noteAt(kpi.id, params.month));
      const [read] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO pilot_kpi_month (kpi_id, month, self_ct, self_level, self_at, created_at, updated_at) VALUES (:id, :month, :ct, :level, :at, :at, :at)
             ON CONFLICT (kpi_id, month) DO UPDATE SET self_ct = excluded.self_ct, self_level = excluded.self_level, self_at = excluded.self_at,
                    updated_at = excluded.updated_at, version = pilot_kpi_month.version + 1`,
            { id: kpi.id, month: params.month, ct: sealed, level: body.level, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi_month.write', resource: 'pilot_kpi_month', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: 'self', fields: ['note', 'level'] }),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi_month WHERE kpi_id = :id AND month = :month', { id: kpi.id, month: params.month })],
          guards: [{ ...KPI_STILL_ACTIVE, params: { gk: kpi.id } }],
        },
      );
      return { id: kpi.id, version: Number(read?.[0]?.version ?? 1) };
    },
    { content: true },
  ),

  // API-376: the direct manager's rating, for a month in the window, on an assigned or an own KPI.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-376'],
    async (ctx, { params, body }) => {
      const { kpi, access } = await loadKpi(ctx, params.id);
      if (!access.direct) throw forbidden('kpi_rate_not_direct_manager'); // the person, the managers above and admins may see; only the direct manager rates
      if (kpi.state === 'closed') throw conflict('kpi_closed');
      checkMonth(ctx, kpi, params.month);
      const comment = body.comment === '' ? null : await seal(ctx, body.comment, ratingAt(kpi.id, params.month));
      const [read] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO pilot_kpi_month (kpi_id, month, manager_level, manager_ct, manager_by, manager_at, created_at, updated_at)
             VALUES (:id, :month, :level, :ct, :me, :at, :at, :at)
             ON CONFLICT (kpi_id, month) DO UPDATE SET manager_level = excluded.manager_level, manager_ct = excluded.manager_ct, manager_by = excluded.manager_by,
                    manager_at = excluded.manager_at, updated_at = excluded.updated_at, version = pilot_kpi_month.version + 1`,
            { id: kpi.id, month: params.month, level: body.level, ct: comment, me: ctx.actor.personId, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi_month.write', resource: 'pilot_kpi_month', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: 'manager', fields: ['rating', 'level'] }),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi_month WHERE kpi_id = :id AND month = :month', { id: kpi.id, month: params.month })],
          guards: [{ ...KPI_STILL_ACTIVE, params: { gk: kpi.id } }],
        },
      );
      return { id: kpi.id, version: Number(read?.[0]?.version ?? 1) };
    },
    { content: true },
  ),

  // API-377: my direct reports, with this month's counts over their active KPIs.
  endpoint(PILOT_KPI_ENDPOINTS['API-377'], async (ctx) => {
    const { current } = windowOn(ctx.today);
    const ids = await directReports(ctx, ctx.actor.personId);
    if (ids.length === 0) return { today: ctx.today, month: current, people: [] };
    const bound = JSON.stringify(ids);
    const [people, counts, open] = await wsRead(ctx, [
      peopleStmt(ctx, ids),
      prepare(
        ctx.db,
        `SELECT k.person_id, COUNT(*) AS active_kpis, SUM(m.self_level IS NOT NULL) AS notes, SUM(m.manager_level IS NOT NULL) AS rated,
                SUM(m.self_level IS NOT NULL AND m.manager_level IS NULL) AS to_rate
           FROM pilot_kpi k LEFT JOIN pilot_kpi_month m ON m.kpi_id = k.id AND m.month = :month
          WHERE k.state = 'active' AND k.person_id IN (SELECT value FROM json_each(:ids)) GROUP BY k.person_id`,
        { month: current, ids: bound },
      ),
      prepare(
        ctx.db,
        `SELECT person_id, COUNT(*) AS open FROM pilot_self_feedback WHERE state = 'requested' AND person_id IN (SELECT value FROM json_each(:ids)) GROUP BY person_id`,
        { ids: bound },
      ),
    ]);
    const cardOf = new Map((people ?? []).map((r) => [String(r.id), toPerson(r)]));
    const countOf = new Map((counts ?? []).map((r) => [String(r.person_id), r]));
    const openOf = new Map((open ?? []).map((r) => [String(r.person_id), Number(r.open)]));
    const rows = ids.flatMap((id) => {
      const person = cardOf.get(id);
      if (person === undefined) return [];
      const c = countOf.get(id);
      return [
        {
          person,
          activeKpis: Number(c?.active_kpis ?? 0),
          notesWritten: Number(c?.notes ?? 0),
          rated: Number(c?.rated ?? 0),
          toRate: Number(c?.to_rate ?? 0),
          selfFeedbackOpen: openOf.get(id) ?? 0,
        },
      ];
    });
    return { today: ctx.today, month: current, people: rows };
  }),
];
