// The targets module (API-220 to API-227; packages/contracts/api/ws-targets.ts): quantitative targets for roles measured
// on numbers. Who may do what, for a target of person X:
// - read it, and add entries to it: X, anyone up X's manager chain, and an admin;
// - set, edit or archive it: anyone up X's manager chain, and an admin (not X, unless X is an admin);
// - anyone else has no basis to know it exists: NOT_FOUND, the same answer as for an id that was never made.
// Nothing here holds private notes or 360 answers, so a view-as read needs no holding back (docs/dev/workspace.md).
import {
  type WsTargetUpdate,
  WS_TARGET_MAX_PERIOD_DAYS,
  WS_TARGETS_ENDPOINTS,
} from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { daysBetween, type IsoDate } from '@pms/platform/time';
import {
  activePeople,
  activePerson,
  activity,
  allReports,
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  invalid,
  notFound,
  peopleByIds,
  prepare,
  REPORTS_OF_ME_SQL,
  relationTo,
  type Stmt,
  type WsContext,
  type WsGuard,
  wsAll,
  wsFirst,
  wsRead,
  wsWrite,
  type WsRoute,
} from '../core/index.ts';
import { checkGoal, eligibleGoals, goalRefusal } from './goals.ts';
import { measureTargets, scopeFilter, type TargetRow, targetRow, targetRows } from './read.ts';

const MINE_LIMIT = 200;
const TEAM_LIMIT = 300;
const SUBJECTS_LIMIT = 500;
const ENTRIES_LIMIT = 500;
const CHANGES_LIMIT = 20;

const INSERT_TARGET = `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to,
    target_value, set_by_person_id, state, objective_id, created_at, updated_at)
  VALUES (:id, :subject, :metric, :unit, :direction, :aggregation, :cadence, :label, :from, :to, :value, :by, 'active', :objective, :at, :at)`;

const periodTooLong = (from: string, to: string): boolean => daysBetween(from as IsoDate, to as IsoDate) + 1 > WS_TARGET_MAX_PERIOD_DAYS;

/** The names of the fields of `row` that the update changes, in the words the change log uses. */
function changedFields(row: TargetRow, body: WsTargetUpdate, objectiveId: string | null): { readonly fields: string[]; readonly words: string[] } {
  const checks: readonly (readonly [string, string, boolean])[] = [
    ['metricName', 'the metric name', row.metric_name !== body.metricName],
    ['unit', 'the unit', row.unit !== body.unit],
    ['direction', 'which direction is better', row.direction !== body.direction],
    ['aggregation', 'how entries are combined', row.aggregation !== body.aggregation],
    ['cadence', 'how often entries are due', row.cadence !== body.cadence],
    ['periodLabel', 'the period name', row.period_label !== body.periodLabel],
    ['periodFrom', 'the period dates', row.period_from !== body.periodFrom || row.period_to !== body.periodTo],
    ['targetValue', 'the target value', row.target_value !== body.targetValue],
    ['objectiveId', 'the goal it counts toward', row.objective_id !== objectiveId],
  ];
  const hit = checks.filter(([, , changed]) => changed);
  const fields = hit.map(([field]) => field);
  if (fields.includes('periodFrom')) fields.push('periodTo');
  return { fields, words: hit.map(([, words]) => words) };
}

const sentence = (words: readonly string[]): string => {
  const list = words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
  return `Changed ${list}`;
};

/** A guard of the write: the goal the target counts toward is still active when the write lands (it may have been closed since it was read). */
const goalStillActiveGuard = (goalId: string): WsGuard => ({
  ok: `EXISTS (SELECT 1 FROM ws_objective o WHERE o.id = :gGoal AND o.state = 'active')`,
  params: { gGoal: goalId },
  error: () => goalRefusal('goal_not_active'),
});

/** A row's target, as a target the caller may act on: the row, or NOT_FOUND for no basis and FORBIDDEN for a read-only caller. */
async function actableTarget(ctx: WsContext, id: string): Promise<TargetRow> {
  const row = await targetRow(ctx, id);
  const relation = row === null ? null : await relationTo(ctx, row.subject_id);
  if (row === null || relation === null || !relation.any) throw notFound('target_unknown');
  if (!relation.manager && !relation.admin) throw forbidden('target_not_manager');
  return row;
}

/**
 * A guard of the write: no other active target of these people has this metric and period (both compared without regard
 * to capitals): two of them would split one number's entries. Tested in the write's own transaction, so two requests at the
 * same moment cannot both make one.
 */
const noTwinGuard = (subjectIds: readonly string[], metric: string, label: string, exceptId: string | null, error: () => AppError): WsGuard => ({
  ok: `NOT EXISTS (SELECT 1 FROM ws_target t
        WHERE t.state = 'active' AND t.subject_person_id IN (SELECT value FROM json_each(:tIds))
          AND lower(t.metric_name) = lower(:tMetric) AND lower(t.period_label) = lower(:tLabel) AND t.id <> :tExcept)`,
  params: { tIds: JSON.stringify(subjectIds), tMetric: metric, tLabel: label, tExcept: exceptId ?? '' },
  error,
});

export const targetsEndpoints: readonly WsRoute[] = [
  // API-220: my own targets. Everyone signed in has a basis to read their own.
  endpoint(WS_TARGETS_ENDPOINTS['API-220'], async (ctx, { query }) => {
    const filter = scopeFilter(query.scope, ctx.today);
    const rows = await targetRows(ctx, `t.subject_person_id = :me AND ${filter.sql}`, 't.period_from DESC, t.metric_name, t.id', { me: ctx.actor.personId, ...filter.params }, MINE_LIMIT + 1);
    return { items: await measureTargets(ctx, rows.slice(0, MINE_LIMIT)), truncated: rows.length > MINE_LIMIT };
  }),

  // API-221: my reports' targets at any depth, or everyone's for an admin. The SQL is the check: a caller with no reports
  // and no admin role gets an empty list.
  endpoint(WS_TARGETS_ENDPOINTS['API-221'], async (ctx, { query }) => {
    const filter = scopeFilter(query.scope, ctx.today);
    const who = ctx.actor.isAdmin ? activePerson('s') : `s.id IN ${REPORTS_OF_ME_SQL}`;
    const params: Record<string, string> = { ...filter.params, ...(ctx.actor.isAdmin ? {} : { me: ctx.actor.personId, today: ctx.today }) };
    const department = query.departmentId === undefined ? '' : ' AND s.department_id = :department';
    if (query.departmentId !== undefined) params.department = query.departmentId;
    const rows = await targetRows(ctx, `${who} AND ${filter.sql}${department}`, 's.display_name, s.id, t.period_from DESC, t.metric_name, t.id', params, TEAM_LIMIT + 1);
    const departments = ctx.actor.isAdmin
      ? await wsAll<{ id: string; name: string }>(ctx, `SELECT id, name FROM org_unit WHERE kind = 'department' AND archived = 0 ORDER BY name, id LIMIT 200`)
      : [];
    return { items: await measureTargets(ctx, rows.slice(0, TEAM_LIMIT)), truncated: rows.length > TEAM_LIMIT, departments };
  }),

  // API-222: who the caller may set a target for.
  endpoint(WS_TARGETS_ENDPOINTS['API-222'], async (ctx) => {
    if (ctx.actor.isAdmin) return { items: await activePeople(ctx, { limit: SUBJECTS_LIMIT }) };
    const ids = (await allReports(ctx, ctx.actor.personId)).slice(0, SUBJECTS_LIMIT);
    const people = await peopleByIds(ctx, ids);
    return { items: [...people.values()].sort((a, b) => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id)) };
  }),

  // API-228: the goals a target for these people may count toward in this period (the form's list). The people must be ones the caller may set targets for.
  endpoint(WS_TARGETS_ENDPOINTS['API-228'], async (ctx, { query }) => {
    const subjects = [...new Set(query.subjectPersonIds.split(','))];
    if (periodTooLong(query.periodFrom, query.periodTo) || query.periodTo < query.periodFrom) throw invalid(['periodTo']);
    const reach = ctx.actor.isAdmin ? null : new Set(await allReports(ctx, ctx.actor.personId));
    if (reach !== null && subjects.some((id) => !reach.has(id))) throw notFound('subject_unknown');
    return { items: await eligibleGoals(ctx, subjects, query.periodFrom, query.periodTo) };
  }),

  // API-223: one target and its history, for anyone with a basis to know it.
  endpoint(WS_TARGETS_ENDPOINTS['API-223'], async (ctx, { params }) => {
    const row = await targetRow(ctx, params.id);
    const relation = row === null ? null : await relationTo(ctx, row.subject_id);
    if (row === null || relation === null || !relation.any) throw notFound('target_unknown');
    const [target] = await measureTargets(ctx, [row]);
    const [entries, changes] = await wsRead(ctx, [
      prepare(
        ctx.db,
        `SELECT e.id, e.entry_on, e.value, e.note, e.updated_at, p.id AS by_id, p.display_name AS by_name
           FROM ws_target_entry e JOIN person p ON p.id = e.entered_by_person_id
          WHERE e.target_id = :id ORDER BY e.entry_on DESC LIMIT :limit`,
        { id: params.id, limit: ENTRIES_LIMIT },
      ),
      prepare(
        ctx.db,
        `SELECT a.id, a.summary, a.created_at, p.id AS actor_id, p.display_name AS actor_name
           FROM ws_activity a LEFT JOIN person p ON p.id = a.actor_person_id
          WHERE a.entity_kind = 'target' AND a.entity_id = :id ORDER BY a.created_at DESC, a.rowid DESC LIMIT :limit`,
        { id: params.id, limit: CHANGES_LIMIT },
      ),
    ]);
    if (target === undefined) throw notFound('target_unknown');
    return {
      target,
      entries: (entries ?? []).map((r) => ({
        id: String(r.id),
        entryOn: String(r.entry_on),
        value: Number(r.value),
        note: String(r.note),
        enteredBy: { id: String(r.by_id), displayName: String(r.by_name) },
        updatedAt: String(r.updated_at),
      })),
      changes: (changes ?? []).map((r) => ({
        id: String(r.id),
        summary: String(r.summary),
        createdAt: String(r.created_at),
        actor: r.actor_id === null ? null : { id: String(r.actor_id), displayName: String(r.actor_name) },
      })),
      canEdit: relation.manager || relation.admin,
      canEnter: relation.any,
    };
  }),

  // API-224: set a target for one or more people. Each must be one the caller manages (at any depth), or the caller is an admin.
  endpoint(WS_TARGETS_ENDPOINTS['API-224'], async (ctx, { body }) => {
    if (periodTooLong(body.periodFrom, body.periodTo)) throw invalid(['periodTo']);
    const subjects = body.subjectPersonIds;
    if (ctx.actor.isAdmin) {
      const known = await wsAll<{ id: string }>(ctx, `SELECT p.id FROM person p WHERE p.id IN (SELECT value FROM json_each(:ids)) AND ${activePerson('p')}`, {
        ids: JSON.stringify(subjects),
      });
      if (known.length !== subjects.length) throw notFound('subject_unknown');
    } else {
      const reports = new Set(await allReports(ctx, ctx.actor.personId));
      if (subjects.some((id) => id !== ctx.actor.personId && !reports.has(id))) throw notFound('subject_unknown');
      if (subjects.includes(ctx.actor.personId)) throw forbidden('target_self');
    }

    // the goal it counts toward is optional: when named it must suit every person the target is set for
    const objectiveId = body.objectiveId ?? null;
    if (objectiveId !== null) await checkGoal(ctx, objectiveId, subjects, body.periodFrom, body.periodTo);

    const ids = subjects.map(() => uuid());
    const changes: Stmt[] = subjects.flatMap((subject, index): Stmt[] => {
      const id = ids[index] ?? '';
      return [
        prepare(ctx.db, INSERT_TARGET, {
          id,
          subject,
          metric: body.metricName,
          unit: body.unit,
          direction: body.direction,
          aggregation: body.aggregation,
          cadence: body.cadence,
          label: body.periodLabel,
          from: body.periodFrom,
          to: body.periodTo,
          value: body.targetValue,
          by: ctx.actor.personId,
          objective: objectiveId,
          at: ctx.now,
        }),
        activity(ctx, { entityKind: 'target', entityId: id, action: 'created', summary: 'Set the target' }),
      ];
    });
    await wsWrite(ctx, changes, {
      audit: audit(ctx, {
        action: 'target.write',
        resource: 'ws_target',
        ids,
        ...(subjects.length === 1 && subjects[0] !== undefined ? { subjectPersonId: subjects[0] } : {}),
        basis: ctx.actor.isAdmin ? 'admin' : 'manager',
        fields: ['metricName', 'unit', 'direction', 'aggregation', 'cadence', 'periodLabel', 'periodFrom', 'periodTo', 'targetValue', ...(objectiveId === null ? [] : ['objectiveId'])],
      }),
      guards: [
        noTwinGuard(subjects, body.metricName, body.periodLabel, null, () => invalid(['subjectPersonIds'], 'target_exists')),
        ...(objectiveId === null ? [] : [goalStillActiveGuard(objectiveId)]),
      ],
    });
    return { ids };
  }),

  // API-225: change a target's definition. Not an archived one.
  endpoint(WS_TARGETS_ENDPOINTS['API-225'], async (ctx, { params, body }) => {
    const row = await actableTarget(ctx, params.id);
    if (row.state === 'archived') throw conflict('target_archived');
    if (periodTooLong(body.periodFrom, body.periodTo)) throw invalid(['periodTo']);
    // both rules are the write's own guards, tested in this order: no twin, and no entry left outside the period (an entry
    // outside it would still be counted, so the period may only change to one that covers every entry)
    const guards: WsGuard[] = [noTwinGuard([row.subject_id], body.metricName, body.periodLabel, row.id, () => invalid(['metricName'], 'target_exists'))];
    if (body.periodFrom !== row.period_from || body.periodTo !== row.period_to) {
      guards.push({
        ok: 'NOT EXISTS (SELECT 1 FROM ws_target_entry e WHERE e.target_id = :pTarget AND (e.entry_on < :pFrom OR e.entry_on > :pTo))',
        params: { pTarget: row.id, pFrom: body.periodFrom, pTo: body.periodTo },
        error: () => invalid(['periodFrom', 'periodTo'], 'entries_outside_period'),
      });
    }
    // the goal: omitted leaves it as it is, null takes it off, an id changes it. A new goal is checked in full; a goal it already has only against the period,
    // which may have moved out from under it
    const objectiveId = body.objectiveId === undefined ? row.objective_id : body.objectiveId;
    const periodMoved = body.periodFrom !== row.period_from || body.periodTo !== row.period_to;
    if (objectiveId !== null && objectiveId !== row.objective_id) await checkGoal(ctx, objectiveId, [row.subject_id], body.periodFrom, body.periodTo);
    else if (objectiveId !== null && periodMoved) await checkGoal(ctx, objectiveId, [row.subject_id], body.periodFrom, body.periodTo, true);
    if (objectiveId !== null && objectiveId !== row.objective_id) guards.push(goalStillActiveGuard(objectiveId));
    const { fields, words } = changedFields(row, body, objectiveId);
    const changes: Stmt[] = [
      prepare(
        ctx.db,
        `UPDATE ws_target SET metric_name = :metric, unit = :unit, direction = :direction, aggregation = :aggregation, cadence = :cadence,
                period_label = :label, period_from = :from, period_to = :to, target_value = :value, objective_id = :objective, updated_at = :at
          WHERE id = :id AND state = 'active'`,
        {
          id: row.id,
          metric: body.metricName,
          unit: body.unit,
          direction: body.direction,
          aggregation: body.aggregation,
          cadence: body.cadence,
          label: body.periodLabel,
          from: body.periodFrom,
          to: body.periodTo,
          value: body.targetValue,
          objective: objectiveId,
          at: ctx.now,
        },
      ),
    ];
    if (words.length > 0) changes.push(activity(ctx, { entityKind: 'target', entityId: row.id, action: 'updated', summary: sentence(words) }, CHANGED));
    await wsWrite(ctx, changes, {
      audit: audit(ctx, { action: 'target.write', resource: 'ws_target', ids: [row.id], subjectPersonId: row.subject_id, basis: ctx.actor.isAdmin ? 'admin' : 'manager', fields }, CHANGED),
      guards,
    });
    return { id: row.id };
  }),

  // API-226: archive a target: it leaves the current and past lists, and keeps its entries.
  endpoint(WS_TARGETS_ENDPOINTS['API-226'], async (ctx, { params }) => {
    const row = await actableTarget(ctx, params.id);
    if (row.state === 'archived') throw conflict('target_archived');
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `UPDATE ws_target SET state = 'archived', updated_at = :at WHERE id = :id AND state = 'active'`, { id: row.id, at: ctx.now }),
        activity(ctx, { entityKind: 'target', entityId: row.id, action: 'archived', summary: 'Archived the target' }, CHANGED),
      ],
      { audit: audit(ctx, { action: 'target.write', resource: 'ws_target', ids: [row.id], subjectPersonId: row.subject_id, basis: ctx.actor.isAdmin ? 'admin' : 'manager', fields: ['state'] }, CHANGED) },
    );
    return { id: row.id };
  }),

  // API-227: add an entry for a date inside the period and not in the future; one for the same date is replaced.
  endpoint(WS_TARGETS_ENDPOINTS['API-227'], async (ctx, { params, body }) => {
    const row = await targetRow(ctx, params.id);
    const relation = row === null ? null : await relationTo(ctx, row.subject_id);
    if (row === null || relation === null || !relation.any) throw notFound('target_unknown');
    if (row.state === 'archived') throw conflict('target_archived');
    if (body.entryOn < row.period_from || body.entryOn > row.period_to || body.entryOn > ctx.today) throw invalid(['entryOn']);
    const existing = await wsFirst<{ id: string }>(ctx, 'SELECT id FROM ws_target_entry WHERE target_id = :target AND entry_on = :on', { target: row.id, on: body.entryOn });
    const id = existing?.id ?? uuid();
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_target_entry (id, target_id, entry_on, value, note, entered_by_person_id, created_at, updated_at)
           VALUES (:id, :target, :on, :value, :note, :by, :at, :at)
           ON CONFLICT (target_id, entry_on) DO UPDATE SET value = excluded.value, note = excluded.note,
             entered_by_person_id = excluded.entered_by_person_id, updated_at = excluded.updated_at`,
          { id, target: row.id, on: body.entryOn, value: body.value, note: body.note, by: ctx.actor.personId, at: ctx.now },
        ),
      ],
      {
        audit: audit(ctx, {
          action: 'target.write',
          resource: 'ws_target_entry',
          ids: [id],
          subjectPersonId: row.subject_id,
          basis: relation.self ? 'self' : relation.admin ? 'admin' : 'manager',
          fields: ['entryOn', 'value', 'note'],
        }),
        // the target is as it was read: still active, and its period still holds the date
        guards: [
          { ok: `EXISTS (SELECT 1 FROM ws_target t WHERE t.id = :gTarget AND t.state = 'active')`, params: { gTarget: row.id }, error: () => conflict('target_archived') },
          {
            ok: 'EXISTS (SELECT 1 FROM ws_target t WHERE t.id = :gTarget AND t.period_from <= :gOn AND t.period_to >= :gOn)',
            params: { gTarget: row.id, gOn: body.entryOn },
            error: () => invalid(['entryOn']),
          },
        ],
      },
    );
    return { id, replaced: existing !== null };
  }),
];
