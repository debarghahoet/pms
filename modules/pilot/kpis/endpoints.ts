// KPIs and their monthly entries (API-370 to API-377 and API-414; paths under /api/v1/pilot; contracts in packages/contracts/api/pilot.ts).
// - Who sees a person's KPIs: the person, their manager chain and admins. Anyone else: NOT_FOUND, as for an id that doesn't exist.
// - Who creates: the person (an own KPI, no approval) or their direct manager (an assigned one). Nobody else, admins included.
// - Who edits, closes, reopens or deletes: the creator side. An assigned KPI: the person's current direct manager. An own one: the person.
//   A delete is allowed only while no month has an entry; closing keeps the history.
// - Notes are monthly for every KPI: the current and the previous month (IST) may be written (decision P5), by the person alone.
// - Ratings are once for each period of the KPI (decision P9: monthly, quarterly, half-yearly or yearly): the direct manager rates with
//   a comment (decision P4: assigned and own KPIs alike), from the first day of the period's last month to the end of the next.
// - A KPI's period is its person's department's default (an admin sets it, API-378 and API-379) unless its creator chose one; so is its
//   check-in cadence (P12: monthly, every 2 months or quarterly), which the creator side may change as it changes the period. A cadence
//   applies from the IST month it is set in (`checkin_from`, review R3): a block that began before it is never asked for.
// - After a check-in (API-375), a rating (API-376), or a close, reopen, period or cadence change (API-373) or a delete (API-374), the
//   reminders it may have cleared are settled (modules/pilot/notify/reminders.ts; review R5). That runs after the write and never fails
//   it: a failure is logged, and the next scheduled run settles it.
// - The person sees the rating at once (decision P6). Nothing is a number on screen: the contracts give labels.
// Every update sets `version = version + 1` (db/schema/pilot.ts), and an update names the version it was based on.
import {
  checkinSince,
  checkinsOwed,
  isRatingOpen,
  openRatingPeriods,
  PILOT_KPI_ENDPOINTS,
  PILOT_PERIOD,
  type PilotCheckin,
  type PilotKpiUpdateBody,
  type PilotPeriod,
  type PilotTeam,
  periodOf,
} from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { log } from '@pms/platform/log';
import {
  audit,
  CHANGED,
  conflict,
  directReports,
  endpoint,
  forbidden,
  isActivePerson,
  managerOf,
  notFound,
  peopleStmt,
  prepare,
  seal,
  toPerson,
  type WsContext,
  wsAll,
  wsFirst,
  wsRead,
  type WsRoute,
  wsWrite,
} from '@pms/workspace';
import { accessTo, type KpiAccess, requireAccess } from './access.ts';
import { settleAfterCheckin, settleAfterKpiChange, settleAfterRating } from '../notify/reminders.ts';
import { buildView, DEPARTMENT_DEFAULTS_SQL, descriptionAt, type KpiHead, KPIS_PER_PERSON, noteAt, ratingAt, ratingOpenFor } from './model.ts';
import { monthMadeIn, monthOf, monthsBefore, windowOn } from './months.ts';

const stale = (reason: string): AppError => new AppError('CONFLICT_STALE', { reason });

/**
 * `managerId`'s direct reports, with the check-ins due and written and the ratings that can be given now, over their active KPIs. A check-in
 * counts only for a KPI whose cadence has one due (the one rule, `checkinsOwed`): a KPI between due months is in neither count.
 */
async function teamOf(ctx: WsContext, managerId: string): Promise<PilotTeam> {
  const { current } = windowOn(ctx.today);
  const ids = await directReports(ctx, managerId);
  if (ids.length === 0) return { today: ctx.today, month: current, people: [] };
  const bound = JSON.stringify(ids);
  // every period that could be open today, for the ratings of every kind
  const possible = [...new Set(PILOT_PERIOD.flatMap((kind) => openRatingPeriods(kind, ctx.today)))];
  // the months a check-in may have been written in for a block still owed: the block due last month starts at most three months back
  const writtenSince = monthsBefore(current, 3);
  const [people, kpis, ratings, open, checkins] = await wsRead(ctx, [
    peopleStmt(ctx, ids),
    prepare(
      ctx.db,
      `SELECT k.id, k.person_id, k.period, k.checkin, k.checkin_from, k.state, k.created_at
         FROM pilot_kpi k WHERE k.state = 'active' AND k.person_id IN (SELECT value FROM json_each(:ids))`,
      { ids: bound },
    ),
    prepare(
      ctx.db,
      `SELECT r.kpi_id, r.period_id FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id
        WHERE k.person_id IN (SELECT value FROM json_each(:ids)) AND r.period_id IN (SELECT value FROM json_each(:periods))`,
      { ids: bound, periods: JSON.stringify(possible) },
    ),
    prepare(
      ctx.db,
      `SELECT person_id, COUNT(*) AS open FROM pilot_self_feedback WHERE state = 'requested' AND person_id IN (SELECT value FROM json_each(:ids)) GROUP BY person_id`,
      { ids: bound },
    ),
    prepare(
      ctx.db,
      `SELECT m.kpi_id, m.month FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id
        WHERE k.state = 'active' AND m.self_ct IS NOT NULL AND m.month >= :since AND k.person_id IN (SELECT value FROM json_each(:ids))`,
      { since: writtenSince, ids: bound },
    ),
  ]);
  const cardOf = new Map((people ?? []).map((r) => [String(r.id), toPerson(r)]));
  const given = new Set((ratings ?? []).map((r) => `${String(r.kpi_id)}|${String(r.period_id)}`));
  const openOf = new Map((open ?? []).map((r) => [String(r.person_id), Number(r.open)]));
  const writtenOf = new Map<string, string[]>();
  for (const r of checkins ?? []) writtenOf.set(String(r.kpi_id), [...(writtenOf.get(String(r.kpi_id)) ?? []), String(r.month)]);
  const tally = new Map<string, { active: number; due: number; written: number; rateable: number; rated: number }>();
  for (const k of kpis ?? []) {
    const t = tally.get(String(k.person_id)) ?? { active: 0, due: 0, written: 0, rateable: 0, rated: 0 };
    const cadence = k.checkin as PilotCheckin;
    const since = checkinSince(monthMadeIn(String(k.created_at)), k.checkin_from === null ? null : String(k.checkin_from));
    if (checkinsOwed(cadence, ctx.today, [], since).length > 0) {
      t.due += 1;
      if (checkinsOwed(cadence, ctx.today, writtenOf.get(String(k.id)) ?? [], since).length === 0) t.written += 1;
    }
    const windows = ratingOpenFor({ state: String(k.state), period: k.period as PilotPeriod, created_at: String(k.created_at) }, ctx.today);
    t.active += 1;
    if (windows.length > 0) {
      t.rateable += 1;
      if (windows.every((w) => given.has(`${String(k.id)}|${w}`))) t.rated += 1;
    }
    tally.set(String(k.person_id), t);
  }
  const rows = ids.flatMap((id) => {
    const person = cardOf.get(id);
    if (person === undefined) return [];
    const t = tally.get(id) ?? { active: 0, due: 0, written: 0, rateable: 0, rated: 0 };
    return [{ person, activeKpis: t.active, checkinsDue: t.due, checkinsWritten: t.written, rateable: t.rateable, rated: t.rated, toRate: t.rateable - t.rated, selfFeedbackOpen: openOf.get(id) ?? 0 }];
  });
  return { today: ctx.today, month: current, people: rows };
}

/** A KPI the signed-in person may know of, with what they are to its person; NOT_FOUND for an unknown KPI and for no basis alike. */
async function loadKpi(ctx: WsContext, id: string): Promise<{ kpi: KpiHead; access: KpiAccess }> {
  const kpi = await wsFirst<KpiHead>(ctx, 'SELECT id, person_id, origin, state, period, checkin, title, description_ct, created_at, version FROM pilot_kpi WHERE id = :id', { id });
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

/** The default period and check-in cadence of a person's department. */
async function defaultsOf(ctx: WsContext, personId: string): Promise<{ period: PilotPeriod; checkin: PilotCheckin }> {
  const row = await wsFirst<{ period: PilotPeriod; checkin: PilotCheckin }>(ctx, DEPARTMENT_DEFAULTS_SQL, { p: personId });
  return { period: row?.period ?? 'monthly', checkin: row?.checkin ?? 'monthly' };
}

/** Settles the reminders a saved check-in, rating or KPI change may have cleared. After the write, and never its failure: logged instead. */
async function settleQuietly(what: 'checkin' | 'rating' | 'kpi', settle: () => Promise<void>): Promise<void> {
  try {
    await settle();
  } catch (e) {
    log.failure('pilot.notify.settle_failed', e, { what });
  }
}

const KPI_STILL_ACTIVE = { ok: `EXISTS (SELECT 1 FROM pilot_kpi WHERE id = :gk AND state = 'active')`, error: () => conflict('kpi_closed') } as const;

export const kpisEndpoints: readonly WsRoute[] = [
  // API-370: my KPIs.
  endpoint(PILOT_KPI_ENDPOINTS['API-370'], async (ctx) => buildView(ctx, ctx.actor.personId, { self: true, direct: false, chain: false, sees: true }), { content: true }),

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
      const defaults = body.period === undefined || body.checkin === undefined ? await defaultsOf(ctx, body.personId) : null;
      const period = body.period ?? defaults?.period ?? 'monthly';
      const checkin = body.checkin ?? defaults?.checkin ?? 'monthly';
      const description = body.description === undefined || body.description === '' ? null : await seal(ctx, body.description, descriptionAt(id));
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO pilot_kpi (id, person_id, origin, created_by, title, description_ct, state, period, checkin, checkin_from, closed_at, created_at, updated_at)
             VALUES (:id, :person, :origin, :me, :title, :description, 'active', :period, :checkin, :from, NULL, :at, :at)`,
            { id, person: body.personId, origin, me: ctx.actor.personId, title: body.title, description, period, checkin, from: monthOf(ctx.today), at: ctx.now },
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
      const period = change.period ?? kpi.period;
      const checkin = change.checkin ?? kpi.checkin;
      const checkinFrom = checkin === kpi.checkin ? null : monthOf(ctx.today); // a new cadence applies from this month (R3); the same one keeps its month
      const closedAt = state === 'closed' ? (kpi.state === 'closed' ? 'keep' : ctx.now) : null;
      const fields = [...(change.title === undefined ? [] : ['title']), ...(change.description === undefined ? [] : ['description']), ...(change.state === undefined ? [] : ['state']), ...(change.period === undefined ? [] : ['period']), ...(change.checkin === undefined ? [] : ['checkin'])];
      const [read] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE pilot_kpi SET title = :title, description_ct = :description, state = :state, period = :period, checkin = :checkin,
                    checkin_from = COALESCE(:from, checkin_from),
                    closed_at = CASE WHEN :closed = 'keep' THEN closed_at ELSE :closed END, updated_at = :at, version = version + 1
              WHERE id = :id AND version = :v`,
            { id: kpi.id, v: kpi.version, title, description, state, period, checkin, from: checkinFrom, closed: closedAt, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi.write', resource: 'pilot_kpi', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: access.self ? 'self' : 'manager', fields }, CHANGED),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi WHERE id = :id', { id: kpi.id })],
          guards: [{ ok: 'EXISTS (SELECT 1 FROM pilot_kpi WHERE id = :gk AND version = :gv)', params: { gk: kpi.id, gv: kpi.version }, error: () => stale('kpi_version') }],
        },
      );
      if (state !== kpi.state || period !== kpi.period || checkin !== kpi.checkin) {
        await settleQuietly('kpi', () => settleAfterKpiChange(ctx.db, kpi.person_id, ctx.today, ctx.now));
      }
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
      guards: [
        {
          ok: 'NOT EXISTS (SELECT 1 FROM pilot_kpi_month WHERE kpi_id = :gk) AND NOT EXISTS (SELECT 1 FROM pilot_kpi_rating WHERE kpi_id = :gk)',
          params: { gk: kpi.id },
          error: () => conflict('kpi_has_entries'),
        },
      ],
    });
    await settleQuietly('kpi', () => settleAfterKpiChange(ctx.db, kpi.person_id, ctx.today, ctx.now)); // the person, read before the row went
    return { id: kpi.id };
  }),

  // API-375: the person's note for a month in the window.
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
            `INSERT INTO pilot_kpi_month (kpi_id, month, self_ct, self_at, created_at, updated_at) VALUES (:id, :month, :ct, :at, :at, :at)
             ON CONFLICT (kpi_id, month) DO UPDATE SET self_ct = excluded.self_ct, self_level = NULL, self_at = excluded.self_at,
                    updated_at = excluded.updated_at, version = pilot_kpi_month.version + 1`,
            { id: kpi.id, month: params.month, ct: sealed, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi_month.write', resource: 'pilot_kpi_month', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: 'self', fields: ['note'] }),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi_month WHERE kpi_id = :id AND month = :month', { id: kpi.id, month: params.month })],
          guards: [{ ...KPI_STILL_ACTIVE, params: { gk: kpi.id } }],
        },
      );
      await settleQuietly('checkin', () => settleAfterCheckin(ctx.db, kpi.id, params.month, ctx.today, ctx.now));
      return { id: kpi.id, version: Number(read?.[0]?.version ?? 1) };
    },
    { content: true },
  ),

  // API-376: the direct manager's rating for one period of the KPI, while its window is open, on an assigned or an own KPI.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-376'],
    async (ctx, { params, body }) => {
      const { kpi, access } = await loadKpi(ctx, params.id);
      if (!access.direct) throw forbidden('kpi_rate_not_direct_manager'); // the person, the managers above and admins may see; only the direct manager rates
      if (kpi.state === 'closed') throw conflict('kpi_closed');
      const period = periodOf(params.periodId);
      if (period === null) throw notFound('kpi_period_unknown');
      // a period of another kind than the KPI's, one whose window is shut or not yet open, or one that ended before the KPI was made
      if (period.kind !== kpi.period || !isRatingOpen(period.id, ctx.today) || period.last < monthMadeIn(kpi.created_at)) {
        throw new AppError('WINDOW_CLOSED', { reason: 'kpi_rating_window' });
      }
      const comment = body.comment === '' ? null : await seal(ctx, body.comment, ratingAt(kpi.id, period.id));
      const [read] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO pilot_kpi_rating (kpi_id, period_id, level, comment_ct, rated_by, rated_at, created_at, updated_at)
             VALUES (:id, :period, :level, :ct, :me, :at, :at, :at)
             ON CONFLICT (kpi_id, period_id) DO UPDATE SET level = excluded.level, comment_ct = excluded.comment_ct, rated_by = excluded.rated_by,
                    rated_at = excluded.rated_at, updated_at = excluded.updated_at, version = pilot_kpi_rating.version + 1`,
            { id: kpi.id, period: period.id, level: body.level, ct: comment, me: ctx.actor.personId, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.kpi_month.write', resource: 'pilot_kpi_rating', ids: [kpi.id], subjectPersonId: kpi.person_id, basis: 'manager', fields: ['rating', 'level'] }),
          reads: [prepare(ctx.db, 'SELECT version FROM pilot_kpi_rating WHERE kpi_id = :id AND period_id = :period', { id: kpi.id, period: period.id })],
          guards: [{ ...KPI_STILL_ACTIVE, params: { gk: kpi.id } }],
        },
      );
      await settleQuietly('rating', () => settleAfterRating(ctx.db, kpi.id, period.id, ctx.today, ctx.now));
      return { id: kpi.id, version: Number(read?.[0]?.version ?? 1) };
    },
    { content: true },
  ),

  // API-377: my direct reports (teamOf).
  endpoint(PILOT_KPI_ENDPOINTS['API-377'], async (ctx) => teamOf(ctx, ctx.actor.personId)),

  // API-414: the direct reports of someone the viewer may see, and whom that person reports to. The viewer is the person, above them on
  // their line, or an admin (requireAccess), so the person's manager is the viewer, below the viewer, or someone an admin may see anyway.
  endpoint(
    PILOT_KPI_ENDPOINTS['API-414'],
    async (ctx, { params }) => {
      await requireAccess(ctx, params.personId);
      const team = await teamOf(ctx, params.personId);
      const managerId = await managerOf(ctx, params.personId);
      const [rows] = managerId === null ? [[]] : await wsRead(ctx, [peopleStmt(ctx, [managerId])]);
      const first = rows?.[0];
      return { ...team, reportsTo: first === undefined ? null : toPerson(first) };
    },
  ),

  // API-378: every department with its default period and check-in cadence, for an admin to see and change.
  endpoint(PILOT_KPI_ENDPOINTS['API-378'], async (ctx) => {
    if (!ctx.actor.isAdmin) throw notFound('pilot_departments_admin_only');
    const rows = await wsAll<{ id: string; name: string; period: PilotPeriod; checkin: PilotCheckin }>(
      ctx,
      `SELECT u.id, u.name, COALESCE(dp.period, 'monthly') AS period, COALESCE(dp.checkin, 'monthly') AS checkin
         FROM org_unit u LEFT JOIN pilot_department_period dp ON dp.org_unit_id = u.id
        WHERE u.kind = 'department' ORDER BY u.name, u.id LIMIT 500`,
    );
    return { items: rows.map((r) => ({ department: { id: r.id, name: r.name }, period: r.period, checkin: r.checkin })) };
  }),

  // API-379: set a department's default period, its default check-in cadence, or both (what is left out keeps its value; 'monthly' for a
  // department with none set). They start the KPIs made from now on; the KPIs that exist keep theirs.
  endpoint(PILOT_KPI_ENDPOINTS['API-379'], async (ctx, { params, body }) => {
    if (!ctx.actor.isAdmin) throw notFound('pilot_departments_admin_only');
    const unit = await wsFirst<{ id: string; name: string }>(ctx, `SELECT id, name FROM org_unit WHERE id = :id AND kind = 'department'`, { id: params.id });
    if (unit === null) throw notFound('pilot_department_unknown');
    const fields = [...(body.period === undefined ? [] : ['period']), ...(body.checkin === undefined ? [] : ['checkin'])];
    const [read] = await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO pilot_department_period (org_unit_id, period, checkin, updated_by, created_at, updated_at)
           VALUES (:id, COALESCE(:period, 'monthly'), COALESCE(:checkin, 'monthly'), :me, :at, :at)
           ON CONFLICT (org_unit_id) DO UPDATE SET period = COALESCE(:period, pilot_department_period.period), checkin = COALESCE(:checkin, pilot_department_period.checkin),
                  updated_by = excluded.updated_by, updated_at = excluded.updated_at, version = pilot_department_period.version + 1`,
          { id: unit.id, period: body.period ?? null, checkin: body.checkin ?? null, me: ctx.actor.personId, at: ctx.now },
        ),
      ],
      {
        audit: audit(ctx, { action: 'workspace.setting', resource: 'pilot_department_period', ids: [unit.id], basis: 'admin', fields }),
        reads: [prepare(ctx.db, 'SELECT period, checkin FROM pilot_department_period WHERE org_unit_id = :id', { id: unit.id })],
      },
    );
    const row = read?.[0];
    return {
      department: { id: unit.id, name: unit.name },
      period: (row?.period as PilotPeriod | undefined) ?? body.period ?? 'monthly',
      checkin: (row?.checkin as PilotCheckin | undefined) ?? body.checkin ?? 'monthly',
    };
  }),
];
