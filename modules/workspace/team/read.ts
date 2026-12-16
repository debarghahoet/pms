// My team's reads (API-360, API-361): every statement of either answer, built once and sent as one batch (one query against
// the request's budget). The two answers read the same tables by the same rules; they differ only in whose rows they cover,
// which is a `Scope`: every active person below the signed-in person (the team), or one person (who is below them, or any
// person for an admin). The scope is part of every statement (a subquery, or the person's id checked against the reach), so
// no list of ids is ever bound, and one person's figures are the team's row for them.
// Nothing here selects a sealed column, a note, an answer, a reviewer or a title other than a goal's and a target's: counts,
// dates, names and statuses only. What the feedback and reviews modules keep from someone is kept here too, as Insights does
// (see `NOT_MINE` and `COUNTABLE`).
import { WS_HOME_STALE_DAYS } from '@pms/contracts/api';
import { addMs, type IsoDate, istEndUtc, istStartUtc } from '@pms/platform/time';
import { primaryLine } from '@pms/policy';
import { prepare, REPORTS_OF_ME_SQL, type Stmt, type WsContext } from '../core/index.ts';
import { GOAL_COLUMNS, GOAL_FROM, TARGET_COLUMNS } from '../home/read.ts';

const DAY_MS = 86_400_000;
const LINE = primaryLine('rl');

/** The most rows each read holds; a team or a person with more is shown the figures of the first. */
export const LIMITS = { people: 500, goals: 6000, targets: 2000, meetings: 1000, grades: 5, seriesGoals: 2000, seriesUpdates: 3000, prevUpdates: 6000 } as const;

/** Whose rows an answer covers. */
export type Scope = { readonly kind: 'team' } | { readonly kind: 'person'; readonly id: string };

/** The windows an answer is read for: the quarter, the one before it, and the weeks of the chart. */
export interface TeamWindow {
  readonly from: string;
  readonly to: string;
  readonly previousFrom: string;
  readonly previousTo: string;
  /** The last day of the chart: today, or the quarter's last day when the quarter is over. */
  readonly seriesTo: string;
  readonly seriesFrom: string;
  /** The running quarter, which the to-do counts (the attention list) are read for whatever quarter is chosen. */
  readonly liveFrom: string;
  readonly liveTo: string;
  /** Whether the quarter chosen is the running one; the live reads below are then the quarter's own and are not made twice. */
  readonly isLive: boolean;
  /**
   * Where "still open" things begin to count for the quarter: a quarter in the past or the future holds only what falls inside it, and the
   * running one also what was carried in (an action item or a check-in from before it that is still to do).
   */
  readonly openFrom: string;
}

/** Positions in the batch, so the builder reads each answer by name. */
export const AT = {
  people: 0,
  firstJoined: 1,
  goals: 2,
  prevUpdates: 3,
  targets: 4,
  held: 5,
  heldTeam: 6,
  actions: 7,
  meetingsWithMe: 8,
  feedback: 9,
  stale: 10,
  reviews: 11,
  checkinsLast: 12,
  checkinsDue: 13,
  seriesGoals: 14,
  seriesUpdates: 15,
  /** The running quarter's goals and targets of the people in scope, read only when another quarter is chosen (the attention list is today's). */
  liveGoals: 16,
  liveTargets: 17,
  /** Manager reviews the caller still owes, in the running cycle (today's). */
  reviewsWaiting: 18,
  /** Check-ins still to hold that fall in the quarter. */
  checkinsQuarter: 19,
  grades: 20,
} as const;

/**
 * SQL: request `r` is one whose count the caller may see: a request always; feedback given unasked only when its author shared
 * it with the subject's manager chain and the subject is below the caller. The marker is the feedback module's own question id
 * (the insights module writes it again for the same reason: a module reads the tables, never another's code).
 */
const COUNTABLE = `(r.kind = 'request' OR (EXISTS (SELECT 1 FROM json_each(r.questions_json) q WHERE json_extract(q.value, '$.id') = 'shared_with_manager')
    AND r.subject_person_id IN ${REPORTS_OF_ME_SQL}))`;
/** SQL: a feedback request's subject is neither the caller nor the admin viewing as them (who has been asked about a person is kept from that person). */
const NOT_MINE = `r.subject_person_id <> :me AND r.subject_person_id <> :viewer`;
/**
 * SQL: the review cycle that belongs to the quarter: the latest whose period overlaps it that has started (a quarter that is over also has its closed
 * cycles). For the running quarter it is the running cycle, the one Insights reads.
 */
const QUARTER_CYCLE = `(SELECT c.id FROM ws_review_cycle c WHERE (c.state NOT IN ('draft', 'closed') OR (c.state = 'closed' AND :to < :today)) AND c.period_from <= :to AND c.period_to >= :from ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT 1)`;
/** SQL: the running review cycle as of today, whatever quarter is chosen: what the manager still owes is a to-do, not a figure of the quarter. */
const LIVE_CYCLE = `(SELECT c.id FROM ws_review_cycle c WHERE c.state NOT IN ('draft', 'closed') AND c.period_from <= :liveTo AND c.period_to >= :liveFrom ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT 1)`;
const STILL_TO_HOLD = `a.state IN ('pending', 'in_progress')`;

type Binds = Readonly<Record<string, string | number | null>>;

/** One bound statement: only the parameters its text names are given, as the database layer insists. */
function statement(ctx: WsContext, sql: string, all: Binds): Stmt {
  const params: Record<string, string | number | null> = {};
  for (const [, name] of sql.matchAll(/:([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (name !== undefined) params[name] = all[name] ?? null;
  }
  return prepare(ctx.db, sql, params);
}

/** The statements of an answer for `scope` and quarter window `w`, in the order of `AT` (the person's grades last, for a person only). */
export function teamStatements(ctx: WsContext, scope: Scope, w: TeamWindow): Stmt[] {
  const team = scope.kind === 'team';
  /** SQL: column `col` is a person in scope. A person is checked against the reach too, unless the caller is an admin. */
  const inScope = (col: string): string => (team ? `${col} IN ${REPORTS_OF_ME_SQL}` : `(${col} = :subject AND (:admin = 1 OR ${col} IN ${REPORTS_OF_ME_SQL}))`);
  const all: Binds = {
    me: ctx.actor.personId,
    // never null: `<> NULL` is never true, so a missing viewer would hide every row; an empty string is no one's id
    viewer: ctx.viewAs?.adminPersonId ?? '',
    subject: scope.kind === 'person' ? scope.id : null,
    admin: ctx.actor.isAdmin ? 1 : 0,
    today: ctx.today,
    now: ctx.now,
    from: w.from,
    to: w.to,
    previousFrom: w.previousFrom,
    previousTo: w.previousTo,
    fromAt: istStartUtc(w.from as IsoDate),
    toAt: istEndUtc(w.to as IsoDate),
    previousFromAt: istStartUtc(w.previousFrom as IsoDate),
    previousToAt: istEndUtc(w.previousTo as IsoDate),
    staleBefore: addMs(ctx.now, -WS_HOME_STALE_DAYS * DAY_MS),
    seriesFrom: w.seriesFrom,
    seriesTo: w.seriesTo,
    liveFrom: w.liveFrom,
    liveTo: w.liveTo,
    liveOn: w.isLive ? 0 : 1,
    openFrom: w.openFrom,
    openFromAt: istStartUtc(w.openFrom as IsoDate),
  };
  const run = (sql: string): Stmt => statement(ctx, sql, all);
  /** The targets of the people in scope that touch `from`..`to` (and `previousFrom` before), each with its entries added up to today and to `previousTo`. */
  const targetsSql = (to: string, previousFrom: string, from: string, previousTo: string, guard = ''): string =>
    `SELECT t.subject_person_id, ${TARGET_COLUMNS}, t.state,
         (SELECT COUNT(*) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today) AS n,
         (SELECT COALESCE(SUM(e.value), 0) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today) AS total,
         (SELECT e.value FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today ORDER BY e.entry_on DESC LIMIT 1) AS latest,
         (SELECT COUNT(*) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= ${previousTo}) AS prev_n,
         (SELECT COALESCE(SUM(e.value), 0) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= ${previousTo}) AS prev_total,
         (SELECT e.value FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= ${previousTo} ORDER BY e.entry_on DESC LIMIT 1) AS prev_latest
         FROM ws_target t
        WHERE ${guard}${inScope('t.subject_person_id')} AND t.period_from <= ${to} AND t.period_to >= ${previousFrom} AND (t.state = 'active' OR t.period_to < ${from})
        ORDER BY t.subject_person_id, t.period_from DESC, t.metric_name, t.id LIMIT ${LIMITS.targets}`;
  const goalsWhere = (col: string, from: string, to: string): string => `${inScope(col)} AND o.state IN ('active','closed') AND o.period_from <= ${to} AND o.period_to >= ${from}`;

  return [
    // AT.people: who is in scope, with the department, the day they joined and whether the caller is their primary manager
    run(
      `SELECT p.id, p.display_name, p.designation, u.id AS department_id, u.name AS department_name, p.joined_on,
              EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.person_id = p.id AND rl.manager_person_id = :me AND ${LINE}) AS direct
         FROM person p LEFT JOIN org_unit u ON u.id = p.department_id
        WHERE ${inScope('p.id')} ORDER BY p.display_name, p.id LIMIT ${LIMITS.people}`,
    ),
    // AT.firstJoined: where the period picker's list begins (as Home's does)
    run(`SELECT MIN(COALESCE(joined_on, substr(created_at, 1, 10))) AS first_on FROM person`),
    // AT.goals: their active and closed goals that touch the quarter or the one before it, with their key results (Home's read)
    run(
      `SELECT o.owner_person_id, ${GOAL_COLUMNS}, o.period_from, o.period_to FROM ${GOAL_FROM}
        WHERE ${goalsWhere('o.owner_person_id', ':previousFrom', ':to')}
        ORDER BY o.owner_person_id, o.weight DESC, o.title, o.id, k.ordinal, k.id LIMIT ${LIMITS.goals}`,
    ),
    // AT.prevUpdates: each key result's value when the last quarter ended: its latest update by then (the change since the last quarter)
    run(
      `SELECT u.key_result_id, u.value, u.created_at FROM ws_kr_update u
        WHERE u.key_result_id IN (SELECT k.id FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id
                                   WHERE k.state = 'active' AND ${inScope('o.owner_person_id')} AND o.state IN ('active','closed')
                                     AND o.period_from <= :previousTo AND o.period_to >= :previousFrom)
          AND u.created_at <= :previousToAt
          AND NOT EXISTS (SELECT 1 FROM ws_kr_update v WHERE v.key_result_id = u.key_result_id AND v.created_at <= :previousToAt
                             AND (v.created_at > u.created_at OR (v.created_at = u.created_at AND v.id > u.id)))
        LIMIT ${LIMITS.prevUpdates}`,
    ),
    // AT.targets: their targets that touch the quarter (active) or the one before it (any state), with what the entries add up to
    // today and when the last quarter ended
    run(targetsSql(':to', ':previousFrom', ':from', ':previousTo')),
    // AT.held: one-on-ones each person held, whoever with: in the quarter, in the one before, and the latest in the quarter (a meeting counts once for each of its two people)
    run(
      `SELECT person_id, COALESCE(SUM(d BETWEEN :from AND :to), 0) AS held, COALESCE(SUM(d BETWEEN :previousFrom AND :previousTo), 0) AS previous_held,
              MAX(CASE WHEN d BETWEEN :from AND :to AND d <= :today THEN d END) AS last_on
         FROM (SELECT m.organizer_person_id AS person_id, m.scheduled_on AS d FROM ws_meeting m
                WHERE m.state = 'completed' AND ${inScope('m.organizer_person_id')}
               UNION ALL
               SELECT m.participant_person_id, m.scheduled_on FROM ws_meeting m
                WHERE m.state = 'completed' AND ${inScope('m.participant_person_id')})
        GROUP BY person_id`,
    ),
    // AT.heldTeam: the same, each meeting once however many of the team are in it
    run(
      `SELECT COALESCE(SUM(m.scheduled_on BETWEEN :from AND :to), 0) AS held, COALESCE(SUM(m.scheduled_on BETWEEN :previousFrom AND :previousTo), 0) AS previous_held
         FROM ws_meeting m
        WHERE m.state = 'completed' AND (${inScope('m.organizer_person_id')} OR ${inScope('m.participant_person_id')})`,
    ),
    // AT.actions: action items each person owns that are not done, and those past their date (Home's counts: all_open and all_overdue, the to-dos), and
    // the same of the meetings that fall in the quarter (open_n and overdue, what the person's page counts), by person: never the item's text
    run(
      `SELECT i.owner_person_id AS person_id, COUNT(*) AS all_open, COALESCE(SUM(i.due_on < :today), 0) AS all_overdue,
              COALESCE(SUM(m.scheduled_on BETWEEN :openFrom AND :to), 0) AS open_n, COALESCE(SUM(i.due_on < :today AND m.scheduled_on BETWEEN :openFrom AND :to), 0) AS overdue
         FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id
        WHERE i.kind = 'action_item' AND i.done = 0 AND ${inScope('i.owner_person_id')} AND m.state <> 'cancelled'
          AND (m.organizer_person_id = i.owner_person_id OR m.participant_person_id = i.owner_person_id)
        GROUP BY i.owner_person_id`,
    ),
    // AT.meetingsWithMe: the caller's own meetings with the people in scope that fall in the quarter: the next one each has (the team), or the next and the latest ones (a person)
    run(
      `SELECT CASE WHEN m.organizer_person_id = :me THEN m.participant_person_id ELSE m.organizer_person_id END AS person_id,
              m.id, m.scheduled_on, m.start_time, m.state
         FROM ws_meeting m
        WHERE ${team ? `m.state = 'scheduled' AND m.scheduled_on >= :today` : `m.state IN ('scheduled', 'completed')`} AND m.scheduled_on BETWEEN :from AND :to
          AND ((m.organizer_person_id = :me AND ${inScope('m.participant_person_id')}) OR (m.participant_person_id = :me AND ${inScope('m.organizer_person_id')}))
        ORDER BY ${team ? 'm.scheduled_on, m.start_time IS NULL, m.start_time, m.id' : 'm.scheduled_on DESC, m.start_time DESC, m.id'} LIMIT ${team ? LIMITS.meetings : 40}`,
    ),
    // AT.feedback: what each person was sent, asked and gave, as counts: received (released to them) in the quarter and the one before,
    // requests they made, and feedback they gave unasked. Never about the caller or the admin viewing as them, and given unasked only
    // where the caller may open it, as Insights counts.
    run(
      `SELECT person_id,
              COALESCE(SUM(metric = 'received' AND at BETWEEN :fromAt AND :toAt), 0) AS received,
              COALESCE(SUM(metric = 'received' AND at BETWEEN :previousFromAt AND :previousToAt), 0) AS previous_received,
              COALESCE(SUM(metric = 'requested' AND at BETWEEN :fromAt AND :toAt), 0) AS requested,
              COALESCE(SUM(metric = 'given' AND at BETWEEN :fromAt AND :toAt), 0) AS given
         FROM (SELECT r.subject_person_id AS person_id, 'received' AS metric, r.released_at AS at FROM ws_feedback_request r
                WHERE ${inScope('r.subject_person_id')} AND r.state = 'released' AND ${NOT_MINE} AND ${COUNTABLE}
               UNION ALL
               SELECT r.requested_by_person_id, 'requested', r.created_at FROM ws_feedback_request r
                WHERE ${inScope('r.requested_by_person_id')} AND r.kind = 'request' AND ${NOT_MINE}
               UNION ALL
               SELECT r.requested_by_person_id, 'given', r.created_at FROM ws_feedback_request r
                WHERE ${inScope('r.requested_by_person_id')} AND r.kind = 'given' AND ${NOT_MINE} AND ${COUNTABLE})
        GROUP BY person_id LIMIT ${LIMITS.people}`,
    ),
    // AT.stale: the goals each person has a key result in that has had no update for a fortnight (Home's stale rule: key results they own, in a current goal)
    run(
      `SELECT x.owner_person_id AS person_id, COUNT(DISTINCT x.objective_id) AS stale FROM (
          SELECT k.owner_person_id, o.id AS objective_id, COALESCE(MAX(u.created_at), k.created_at) AS last_at
            FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id LEFT JOIN ws_kr_update u ON u.key_result_id = k.id
           WHERE ${inScope('k.owner_person_id')} AND k.state = 'active' AND o.state = 'active' AND o.period_from <= :today AND o.period_to >= :today
           GROUP BY k.id HAVING COALESCE(MAX(u.created_at), k.created_at) < :staleBefore) x
        GROUP BY x.owner_person_id`,
    ),
    // AT.reviews: where each person's review is in the quarter's cycle (Insights' stages). Never the caller's own, nor the admin's viewing as them,
    // before it is published.
    run(
      `SELECT r.subject_person_id AS person_id, c.name AS cycle_name,
              CASE WHEN r.acknowledged_at IS NOT NULL THEN 'acknowledged'
                   WHEN r.published_at IS NOT NULL THEN 'published'
                   WHEN r.manager_submitted_at IS NOT NULL THEN 'in_calibration'
                   WHEN r.self_submitted_at IS NOT NULL THEN 'awaiting_manager'
                   ELSE 'awaiting_self' END AS stage,
              (r.manager_submitted_at IS NOT NULL) AS manager_done
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE ${inScope('r.subject_person_id')} AND r.subject_person_id <> :me AND r.subject_person_id <> :viewer AND c.id = ${QUARTER_CYCLE}
        LIMIT ${LIMITS.people}`,
    ),
    // AT.checkinsLast: the date of the latest check-in held for each person in the quarter: the date only, never what was said. As the acknowledgement
    // task reads it, a stint of employment that began after the record belongs to HR alone.
    run(
      `SELECT r.subject_person_id AS person_id, MAX(r.record_on) AS last_on FROM record r
        WHERE r.kind = 'checkin' AND r.state = 'submitted' AND ${inScope('r.subject_person_id')} AND r.record_on BETWEEN :from AND :to
          AND NOT EXISTS (SELECT 1 FROM employment_period e WHERE e.person_id = r.subject_person_id AND e.exited_on IS NULL AND e.joined_on > r.record_on)
        GROUP BY r.subject_person_id`,
    ),
    // AT.checkinsDue: the check-ins still to hold for each person, in a window that is open now and not yet closed (as My tasks reads them,
    // the grace period included): when the earliest is due and how many are past their date. Today's, whatever quarter is chosen: it is a to-do.
    run(
      `SELECT a.subject_person_id AS person_id, MIN(a.due_at) AS next_due, COALESCE(SUM(a.due_at < :now), 0) AS overdue
         FROM assignment a JOIN cycle_window w ON w.id = a.window_id
        WHERE a.kind = 'checkin' AND ${STILL_TO_HOLD} AND w.open_at <= :now AND :now <= a.close_at AND ${inScope('a.subject_person_id')}
        GROUP BY a.subject_person_id`,
    ),
    // AT.seriesGoals and AT.seriesUpdates: the chart's goals (those of the people in scope that touch its weeks) and their updates, newest first (Home's reads)
    run(
      `SELECT o.owner_person_id, ${GOAL_COLUMNS}, o.period_from, o.period_to FROM ${GOAL_FROM}
        WHERE ${goalsWhere('o.owner_person_id', ':seriesFrom', ':seriesTo')} ORDER BY o.id, k.id LIMIT ${LIMITS.seriesGoals}`,
    ),
    run(
      `SELECT u.key_result_id, u.value, u.created_at FROM ws_kr_update u
        WHERE u.key_result_id IN (SELECT k.id FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id
                                   WHERE k.state = 'active' AND ${goalsWhere('o.owner_person_id', ':seriesFrom', ':seriesTo')})
        ORDER BY u.created_at DESC LIMIT ${LIMITS.seriesUpdates}`,
    ),
    // AT.liveGoals and AT.liveTargets: the running quarter's goals and targets of the people in scope, for the attention counts (a goal at risk, a target
    // behind pace), which are today's whatever quarter is chosen. Not read (`:liveOn` is 0) when the quarter chosen is the running one: AT.goals and
    // AT.targets are then these.
    run(
      `SELECT o.owner_person_id, ${GOAL_COLUMNS}, o.period_from, o.period_to FROM ${GOAL_FROM}
        WHERE :liveOn = 1 AND ${goalsWhere('o.owner_person_id', ':liveFrom', ':liveTo')}
        ORDER BY o.owner_person_id, o.weight DESC, o.title, o.id, k.ordinal, k.id LIMIT ${LIMITS.goals}`,
    ),
    run(targetsSql(':liveTo', ':liveFrom', ':liveFrom', ':today', ':liveOn = 1 AND ')),
    // AT.reviewsWaiting: the manager reviews the caller still owes in the running cycle, by person (today's)
    run(
      `SELECT r.subject_person_id AS person_id, COUNT(*) AS waiting
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE ${inScope('r.subject_person_id')} AND r.subject_person_id <> :me AND r.subject_person_id <> :viewer AND c.id = ${LIVE_CYCLE}
          AND r.manager_person_id = :me AND c.state = 'manager_review' AND r.manager_submitted_at IS NULL
        GROUP BY r.subject_person_id`,
    ),
    // AT.checkinsQuarter: the check-ins still to hold that fall in the quarter (those due in it, and for the running quarter those carried in), in a window
    // open now: when the earliest is due and how many are past their date
    run(
      `SELECT a.subject_person_id AS person_id, MIN(a.due_at) AS next_due, COALESCE(SUM(a.due_at < :now), 0) AS overdue
         FROM assignment a JOIN cycle_window w ON w.id = a.window_id
        WHERE a.kind = 'checkin' AND ${STILL_TO_HOLD} AND w.open_at <= :now AND :now <= a.close_at AND a.due_at BETWEEN :openFromAt AND :toAt AND ${inScope('a.subject_person_id')}
        GROUP BY a.subject_person_id`,
    ),
    // AT.grades (a person's only): their published grades of the cycles that fall in the quarter, newest first, in the scale each cycle was made with
    ...(team
      ? []
      : [
          run(
            `SELECT c.name AS cycle_name, r.final_grade, c.grade_scale_json FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
              WHERE ${inScope('r.subject_person_id')} AND r.subject_person_id <> :me AND r.subject_person_id <> :viewer AND r.published_at IS NOT NULL AND r.final_grade IS NOT NULL
                AND c.period_from <= :to AND c.period_to >= :from
              ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT ${LIMITS.grades}`,
          ),
        ]),
  ];
}
