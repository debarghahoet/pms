// The insights reads: who is in scope, and one batch of grouped counts over them. Everything is a count, a date or a
// status: no statement selects a title, a note, an answer or a `_ct` column, and none is declared with content.
// The scope is part of every statement (a subquery), so no list of ids is ever bound.
import { WS_INSIGHTS_FEEDBACK_DAYS, WS_INSIGHTS_MEETING_DAYS, WS_INSIGHTS_PEOPLE_MAX, WS_INSIGHTS_STALE_DAYS, WS_INSIGHTS_WEEKS } from '@pms/contracts/api';
import { addDays, addMs } from '@pms/platform/time';
import { activePerson, prepare, REPORTS_OF_ME_SQL, type SqlParams, type Stmt, type WsContext, wsRead, type WsRow } from '../core/index.ts';

const DAY_MS = 86_400_000;

/**
 * SQL: request `r` is one whose answers the caller may count. A request (kind 'request') always; feedback given unasked
 * only when its author shared it with the subject's manager chain and the caller is in that chain, as the feedback
 * module decides who may open it (an admin outside the chain has no more right to it than anyone else). The marker is
 * the feedback module's own question id, written again here because a module reads the tables, never another's code.
 */
const COUNTABLE_SQL = `(r.kind = 'request' OR (EXISTS (SELECT 1 FROM json_each(r.questions_json) q WHERE json_extract(q.value, '$.id') = 'shared_with_manager')
    AND r.subject_person_id IN ${REPORTS_OF_ME_SQL}))`;

/**
 * SQL: subject column `col` is neither the caller nor the admin viewing as them. Who has been asked about a person and
 * who has answered, and how their review stands before it is published, are kept from that person by the feedback and
 * reviews modules, directly and through a view-as, so their own row carries none of it here either.
 */
const notMine = (col: string): string => `${col} <> :me AND ${col} <> :viewer`;

/** SQL: the active people the caller may look at, before any department filter. An admin sees everyone. */
const reachSql = (admin: boolean): string => (admin ? `(SELECT p.id FROM person p WHERE ${activePerson('p')})` : REPORTS_OF_ME_SQL);

/** SQL: the reach, narrowed to `:dept` when one is given. A department can only narrow: the reach is always in the condition. */
const narrowed = (admin: boolean): string =>
  `SELECT p.id FROM person p WHERE ${activePerson('p')}${admin ? '' : ` AND p.id IN ${REPORTS_OF_ME_SQL}`} AND (:dept IS NULL OR p.department_id = :dept)`;

/** SQL: the people in scope as a subquery of ids: the narrowed reach by name, cut at the most one answer holds. */
const scopeSql = (admin: boolean): string => `(${narrowed(admin)} ORDER BY p.display_name, p.id LIMIT ${WS_INSIGHTS_PEOPLE_MAX})`;

/** What the caller may filter by. */
export interface Reach {
  readonly departments: readonly { readonly id: string; readonly name: string }[];
}

/**
 * Whether the caller may use insights, and the departments they may filter by: one read. An admin may; anyone else
 * only with a person below them. Null is the caller with no basis to know of any of it (the handler answers NOT_FOUND).
 */
export async function reachOf(ctx: WsContext): Promise<Reach | null> {
  const admin = ctx.actor.isAdmin;
  const params: SqlParams = admin ? {} : { me: ctx.actor.personId, today: ctx.today };
  const stmts: Stmt[] = [
    prepare(
      ctx.db,
      `SELECT DISTINCT u.id, u.name FROM person p JOIN org_unit u ON u.id = p.department_id
        WHERE ${activePerson('p')} AND p.id IN ${reachSql(admin)} ORDER BY u.name, u.id LIMIT 100`,
      params,
    ),
  ];
  if (!admin) stmts.unshift(prepare(ctx.db, `SELECT COUNT(*) AS n FROM ${REPORTS_OF_ME_SQL}`, params));
  const [first, second] = await wsRead(ctx, stmts);
  if (!admin && Number(first?.[0]?.n ?? 0) === 0) return null;
  return { departments: ((admin ? first : second) ?? []).map((d) => ({ id: String(d.id), name: String(d.name) })) };
}

/** The raw rows of the figures, by the statement that read them. */
export interface RawFigures {
  readonly total: number;
  readonly people: readonly WsRow[];
  readonly goals: readonly WsRow[];
  readonly targets: readonly WsRow[];
  readonly meetings: readonly WsRow[];
  readonly meetingsTeam: WsRow | undefined;
  readonly meetingsWeekly: readonly WsRow[];
  readonly updatesWeekly: readonly WsRow[];
  readonly feedback: readonly WsRow[];
  readonly feedbackGiven: readonly WsRow[];
  readonly cycle: WsRow | undefined;
  readonly reviews: readonly WsRow[];
}

type Binds = Readonly<Record<string, string | number | null>>;

/** One bound statement: only the parameters its text names are given, as the database layer insists. */
function statement(ctx: WsContext, sql: string, all: Binds): Stmt {
  const params: Record<string, string | number | null> = {};
  for (const [, name] of sql.matchAll(/:([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (name !== undefined) params[name] = all[name] ?? null;
  }
  return prepare(ctx.db, sql, params);
}

/** Every figure's rows for the people in scope, as one read. `department` narrows the scope; null for everyone. */
export async function readFigures(ctx: WsContext, department: string | null): Promise<RawFigures> {
  const admin = ctx.actor.isAdmin;
  const scope = scopeSql(admin);
  const all: Binds = {
    dept: department,
    me: ctx.actor.personId,
    // never null: `<> NULL` is never true, so a missing viewer would hide every row; an empty string is no one's id
    viewer: ctx.viewAs?.adminPersonId ?? '',
    today: ctx.today,
    now: ctx.now,
    staleBefore: addMs(ctx.now, -WS_INSIGHTS_STALE_DAYS * DAY_MS),
    since30: addDays(ctx.today, 1 - WS_INSIGHTS_MEETING_DAYS),
    since60: addDays(ctx.today, 1 - 2 * WS_INSIGHTS_MEETING_DAYS),
    since56: addDays(ctx.today, 1 - 7 * WS_INSIGHTS_WEEKS),
    sinceInstant: addMs(ctx.now, -7 * WS_INSIGHTS_WEEKS * DAY_MS),
    feedbackSince: addMs(ctx.now, -WS_INSIGHTS_FEEDBACK_DAYS * DAY_MS),
  };
  const run = (sql: string): Stmt => statement(ctx, sql, all);

  const [total, people, goals, targets, meetings, meetingsTeam, meetingsWeekly, updatesWeekly, feedback, feedbackGiven, cycle, reviews] = await wsRead(ctx, [
    run(`SELECT COUNT(*) AS n FROM (${narrowed(admin)})`),
    run(
      `SELECT p.id, p.display_name, p.designation, u.id AS department_id, u.name AS department_name
         FROM person p LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE p.id IN ${scope} ORDER BY p.display_name, p.id`,
    ),
    // Goals by owner. "Aligned" is a company goal, or one with a company goal somewhere up its parents (capped, so a loop ends).
    run(
      `WITH RECURSIVE anc (root_id, cur_id, depth) AS (
          SELECT o.id, o.parent_objective_id, 1 FROM ws_objective o
           WHERE o.state = 'active' AND o.parent_objective_id IS NOT NULL AND o.owner_person_id IN ${scope}
          UNION
          SELECT anc.root_id, p.parent_objective_id, anc.depth + 1 FROM anc JOIN ws_objective p ON p.id = anc.cur_id
           WHERE p.parent_objective_id IS NOT NULL AND anc.depth < 8
        ), aligned (id) AS (
          SELECT DISTINCT anc.root_id FROM anc JOIN ws_objective c ON c.id = anc.cur_id WHERE c.level = 'company'
        )
        SELECT o.owner_person_id AS person_id,
               SUM(o.state = 'active') AS active,
               SUM(o.state = 'active' AND o.status = 'on_track') AS on_track,
               SUM(o.state = 'active' AND o.status = 'at_risk') AS at_risk,
               SUM(o.state = 'active' AND o.status = 'off_track') AS off_track,
               SUM(o.state = 'active' AND o.updated_at < :staleBefore) AS stale,
               SUM(o.state = 'active' AND (o.level = 'company' OR o.id IN (SELECT id FROM aligned))) AS aligned,
               SUM(o.state = 'draft' AND o.approval_state = 'submitted') AS awaiting
          FROM ws_objective o
         WHERE o.owner_person_id IN ${scope} AND o.state IN ('active', 'draft')
         GROUP BY o.owner_person_id`,
    ),
    // Active targets whose period includes today, with what their entries add up to; the measure is worked out in code.
    run(
      `SELECT t.subject_person_id AS person_id, t.direction, t.aggregation, t.period_from, t.period_to, t.target_value,
              (SELECT COUNT(*) FROM ws_target_entry e WHERE e.target_id = t.id) AS entries,
              (SELECT COALESCE(SUM(e.value), 0) FROM ws_target_entry e WHERE e.target_id = t.id) AS total,
              (SELECT e.value FROM ws_target_entry e WHERE e.target_id = t.id ORDER BY e.entry_on DESC LIMIT 1) AS latest
         FROM ws_target t
        WHERE t.subject_person_id IN ${scope} AND t.state = 'active' AND t.period_from <= :today AND t.period_to >= :today
        LIMIT 5000`,
    ),
    // One-on-ones held, by person: a meeting counts once for each of its two people.
    run(
      `SELECT person_id, MAX(d) AS last_on, SUM(d >= :since30) AS held
         FROM (SELECT m.organizer_person_id AS person_id, m.scheduled_on AS d FROM ws_meeting m
                WHERE m.state = 'completed' AND m.scheduled_on <= :today AND m.organizer_person_id IN ${scope}
               UNION ALL
               SELECT m.participant_person_id, m.scheduled_on FROM ws_meeting m
                WHERE m.state = 'completed' AND m.scheduled_on <= :today AND m.participant_person_id IN ${scope})
        GROUP BY person_id`,
    ),
    // And each meeting once for the team, in this window and in the one before it.
    run(
      `SELECT COALESCE(SUM(m.scheduled_on >= :since30), 0) AS held, COALESCE(SUM(m.scheduled_on < :since30), 0) AS previous
         FROM ws_meeting m
        WHERE m.state = 'completed' AND m.scheduled_on >= :since60 AND m.scheduled_on <= :today
          AND (m.organizer_person_id IN ${scope} OR m.participant_person_id IN ${scope})`,
    ),
    run(
      `SELECT CAST((julianday(:today) - julianday(m.scheduled_on)) / 7 AS INTEGER) AS week, COUNT(*) AS n
         FROM ws_meeting m
        WHERE m.state = 'completed' AND m.scheduled_on >= :since56 AND m.scheduled_on <= :today
          AND (m.organizer_person_id IN ${scope} OR m.participant_person_id IN ${scope})
        GROUP BY week`,
    ),
    run(
      `SELECT CAST((julianday(:now) - julianday(u.created_at)) / 7 AS INTEGER) AS week, COUNT(*) AS n
         FROM ws_kr_update u
        WHERE u.author_person_id IN ${scope} AND u.created_at > :sinceInstant AND u.created_at <= :now
        GROUP BY week`,
    ),
    // Feedback about each person (their own answers to a self question are not feedback from others), never about the
    // caller or the admin viewing as them, and given feedback only where the caller may open it.
    run(
      `SELECT r.subject_person_id AS person_id,
              SUM(r.kind = 'request') AS asked,
              SUM(r.kind = 'request' AND rv.state = 'submitted') AS responded,
              SUM(r.kind = 'request' AND r.state = 'open' AND rv.state = 'pending') AS pending,
              SUM(rv.state = 'submitted') AS received
         FROM ws_feedback_request r JOIN ws_feedback_reviewer rv ON rv.request_id = r.id
        WHERE r.subject_person_id IN ${scope} AND ${notMine('r.subject_person_id')} AND rv.relationship <> 'self'
          AND r.created_at >= :feedbackSince AND ${COUNTABLE_SQL}
        GROUP BY r.subject_person_id`,
    ),
    // Feedback each person gave: named feedback only, so an anonymous reviewer can't be told from these counts; given
    // feedback only where the caller may open it, so what someone kept between two people stays there; and never on a
    // request about the caller or the viewing admin, whose subject may not know who has answered before it is released.
    run(
      `SELECT rv.reviewer_person_id AS person_id, COUNT(*) AS given
         FROM ws_feedback_reviewer rv JOIN ws_feedback_request r ON r.id = rv.request_id
        WHERE rv.reviewer_person_id IN ${scope} AND rv.state = 'submitted' AND rv.relationship <> 'self' AND ${notMine('r.subject_person_id')}
          AND r.anonymity = 'named' AND r.created_at >= :feedbackSince AND ${COUNTABLE_SQL}
        GROUP BY rv.reviewer_person_id`,
    ),
    // The current review cycle: the latest that has started and is not closed.
    run(
      `SELECT c.id, c.name, c.state FROM ws_review_cycle c WHERE c.state NOT IN ('draft', 'closed')
        ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT 1`,
    ),
    run(
      `SELECT r.subject_person_id AS person_id,
              CASE WHEN r.acknowledged_at IS NOT NULL THEN 'acknowledged'
                   WHEN r.published_at IS NOT NULL THEN 'published'
                   WHEN r.manager_submitted_at IS NOT NULL THEN 'in_calibration'
                   WHEN r.self_submitted_at IS NOT NULL THEN 'awaiting_manager'
                   ELSE 'awaiting_self' END AS stage
         FROM ws_review r
        WHERE r.subject_person_id IN ${scope} AND ${notMine('r.subject_person_id')}
          AND r.cycle_id = (SELECT c.id FROM ws_review_cycle c WHERE c.state NOT IN ('draft', 'closed')
                             ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT 1)`,
    ),
  ]);
  return {
    total: Number(total?.[0]?.n ?? 0),
    people: people ?? [],
    goals: goals ?? [],
    targets: targets ?? [],
    meetings: meetings ?? [],
    meetingsTeam: meetingsTeam?.[0],
    meetingsWeekly: meetingsWeekly ?? [],
    updatesWeekly: updatesWeekly ?? [],
    feedback: feedback ?? [],
    feedbackGiven: feedbackGiven ?? [],
    cycle: cycle?.[0],
    reviews: reviews ?? [],
  };
}
