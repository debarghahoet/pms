// The dashboard's reads: every statement of API-330, built once and sent as one batch (one query against the request's
// budget). Each is keyed on the signed-in person, and every list is bounded. Nothing here selects a sealed column, a
// note, an answer or a reviewer: titles, names, numbers, dates and statuses only.
import { primaryLine } from '@pms/policy';
import { activePerson, prepare, REPORTS_OF_ME_SQL, type SqlParams, type Stmt, type WsContext } from '../core/index.ts';
import { periodOf, quarterOf } from './period.ts';

/** The most rows each list reads; a person with more is shown the figures of the newest. */
export const LIMITS = { goals: 600, updates: 1500, targets: 200, entries: 4000, meetings: 20, feedback: 50, drafts: 50, stale: 50, team: 500, teamGoals: 3000, teamTargets: 2000, seriesGoals: 2000, seriesUpdates: 3000 } as const;

export interface Window {
  readonly from: string;
  readonly to: string;
  readonly previousFrom: string;
  readonly previousTo: string;
  /** The window and the one before it as instants, for columns that hold one. */
  readonly fromAt: string;
  readonly toAt: string;
  readonly previousFromAt: string;
  readonly previousToAt: string;
  /** Today plus the days that count as "soon". */
  readonly soon: string;
  /** An update older than this instant is "not updated". */
  readonly staleBefore: string;
  /** The first day of the progress chart's oldest week, and of the oldest month of the monthly counts. */
  readonly seriesFrom: string;
  readonly monthsFrom: string;
  readonly monthsFromAt: string;
  /** The last day the monthly counts read to: the day the quarter's charts end on (`seriesAnchor`), or today for a quarter that has not begun (it has no months). */
  readonly monthsTo: string;
  readonly monthsToAt: string;
}

export const GOAL_COLUMNS = `o.id, o.title, o.status, o.state, o.weight, o.created_at,
       k.id AS kr_id, k.metric, k.start_value, k.target_value, k.current_value, k.weight AS kr_weight, k.created_at AS kr_created_at`;
export const GOAL_FROM = `ws_objective o LEFT JOIN ws_key_result k ON k.objective_id = o.id AND k.state = 'active'`;
const GOAL_ORDER = `ORDER BY o.weight DESC, o.title, o.id, k.ordinal, k.id`;

export const TARGET_COLUMNS = `t.id, t.metric_name, t.period_label, t.period_from, t.period_to, t.target_value, t.direction, t.aggregation`;
const MY_TARGETS = `t.subject_person_id = :me AND t.period_from <= :to AND t.period_to >= :previousFrom AND (t.state = 'active' OR t.period_to < :from)`;

const NOW_TARGETS = `t.subject_person_id = :me AND t.state = 'active' AND t.period_from <= :nowTo AND t.period_to >= :nowFrom`;

const NOT_CANCELLED_WITH_ME = `m.state <> 'cancelled' AND (m.organizer_person_id = :me OR m.participant_person_id = :me)`;
/** The other person of a meeting the signed-in person is in. */
const OTHER_OF_MEETING = `p.id = CASE WHEN m.organizer_person_id = :me THEN m.participant_person_id ELSE m.organizer_person_id END`;

/** Positions in the batch, so the builder reads each answer by name. */
export const AT = {
  goals: 0,
  updates: 1,
  drafts: 2,
  stale: 3,
  targets: 4,
  entries: 5,
  meetings: 6,
  meetingCounts: 7,
  actions: 8,
  toGive: 9,
  feedbackCounts: 10,
  review: 11,
  assessments: 12,
  reports: 13,
  teamGoals: 14,
  teamTargets: 15,
  approvals: 16,
  signals: 17,
  prefs: 18,
  mineSeriesGoals: 19,
  mineSeriesUpdates: 20,
  teamSeriesGoals: 21,
  teamSeriesUpdates: 22,
  companySeriesGoals: 23,
  companySeriesUpdates: 24,
  targetsMonths: 25,
  entriesMonths: 26,
  heldMonths: 27,
  receivedMonths: 28,
  cycle: 29,
  firstJoined: 30,
  nowTargets: 31,
  nowEntries: 32,
} as const;

/** The goals of a scope that touch the chart's weeks (with their key results), and the updates of those key results, newest first. */
function seriesStmts(ctx: WsContext, w: Window, scope: string, extra: SqlParams): [Stmt, Stmt] {
  const params = { ...extra, to: ctx.today, from: w.seriesFrom };
  const where = `${scope} AND o.state IN ('active','closed') AND o.period_from <= :to AND o.period_to >= :from`;
  return [
    prepare(
      ctx.db,
      `SELECT o.owner_person_id, ${GOAL_COLUMNS}, o.period_from, o.period_to FROM ${GOAL_FROM} WHERE ${where} ORDER BY o.id, k.id LIMIT ${LIMITS.seriesGoals}`,
      params,
    ),
    prepare(
      ctx.db,
      `SELECT u.key_result_id, u.value, u.created_at FROM ws_kr_update u
        WHERE u.key_result_id IN (SELECT k.id FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id WHERE k.state = 'active' AND ${where})
        ORDER BY u.created_at DESC LIMIT ${LIMITS.seriesUpdates}`,
      params,
    ),
  ];
}

/** All of API-330's statements, in the order of `AT`. */
export function homeStatements(ctx: WsContext, w: Window): Stmt[] {
  const me = ctx.actor.personId;
  const today = ctx.today;
  const db = ctx.db;
  const goalWindow = { me, to: w.to, previousFrom: w.previousFrom };
  const running = periodOf(quarterOf(today));
  const nowWindow = { me, nowFrom: running.from, nowTo: running.to };
  const targetWindow = { me, to: w.to, previousFrom: w.previousFrom, from: w.from };
  return [
    // AT.goals: the person's active and closed goals that touch the window or the one before it, with their key results
    prepare(
      db,
      `SELECT ${GOAL_COLUMNS}, o.period_from, o.period_to FROM ${GOAL_FROM}
        WHERE o.owner_person_id = :me AND o.state IN ('active','closed') AND o.period_from <= :to AND o.period_to >= :previousFrom
        ${GOAL_ORDER} LIMIT ${LIMITS.goals}`,
      goalWindow,
    ),
    // AT.updates: their progress updates, newest first, for the trend and the change since the last window
    prepare(
      db,
      `SELECT u.key_result_id, u.value, u.created_at FROM ws_kr_update u
        WHERE u.key_result_id IN (SELECT k.id FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id
                                   WHERE o.owner_person_id = :me AND o.state IN ('active','closed') AND k.state = 'active'
                                     AND o.period_from <= :to AND o.period_to >= :previousFrom)
        ORDER BY u.created_at DESC LIMIT ${LIMITS.updates}`,
      goalWindow,
    ),
    // AT.drafts: their own goals not yet agreed
    prepare(
      db,
      `SELECT o.id, o.title, o.approval_state FROM ws_objective o
        WHERE o.owner_person_id = :me AND o.state = 'draft' AND o.approval_state IN ('draft','returned')
        ORDER BY (o.approval_state = 'returned') DESC, o.updated_at DESC, o.id LIMIT ${LIMITS.drafts}`,
      { me },
    ),
    // AT.stale: key results they own, in a current goal, with no update for a fortnight
    prepare(
      db,
      `SELECT k.id, k.title, o.id AS objective_id, o.title AS objective_title, COALESCE(MAX(u.created_at), k.created_at) AS last_at
         FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id LEFT JOIN ws_kr_update u ON u.key_result_id = k.id
        WHERE k.owner_person_id = :me AND k.state = 'active' AND o.state = 'active' AND o.period_from <= :today AND o.period_to >= :today
        GROUP BY k.id HAVING COALESCE(MAX(u.created_at), k.created_at) < :before
        ORDER BY last_at, k.id LIMIT ${LIMITS.stale}`,
      { me, today, before: w.staleBefore },
    ),
    // AT.targets: targets set for them that touch the window (active) or the one before it (any state)
    prepare(
      db,
      `SELECT ${TARGET_COLUMNS}, t.state FROM ws_target t WHERE ${MY_TARGETS}
        ORDER BY t.period_from DESC, t.metric_name, t.id LIMIT ${LIMITS.targets}`,
      targetWindow,
    ),
    // AT.entries: the entries of those targets, by date
    prepare(
      db,
      `SELECT e.target_id, e.entry_on, e.value FROM ws_target_entry e
        WHERE e.target_id IN (SELECT t.id FROM ws_target t WHERE ${MY_TARGETS})
        ORDER BY e.target_id, e.entry_on LIMIT ${LIMITS.entries}`,
      targetWindow,
    ),
    // AT.meetings: their next scheduled one-on-ones
    prepare(
      db,
      `SELECT m.id, m.scheduled_on, m.start_time, p.id AS other_id, p.display_name AS other_name
         FROM ws_meeting m JOIN person p ON ${OTHER_OF_MEETING}
        WHERE (m.organizer_person_id = :me OR m.participant_person_id = :me) AND m.state = 'scheduled' AND m.scheduled_on >= :today
        ORDER BY m.scheduled_on, m.start_time IS NULL, m.start_time, m.id LIMIT ${LIMITS.meetings}`,
      { me, today },
    ),
    // AT.meetingCounts: held in the window and the one before, and their open and overdue action items
    prepare(
      db,
      `SELECT
         (SELECT COUNT(*) FROM ws_meeting m WHERE (m.organizer_person_id = :me OR m.participant_person_id = :me)
             AND m.state = 'completed' AND m.scheduled_on BETWEEN :from AND :to) AS held,
         (SELECT COUNT(*) FROM ws_meeting m WHERE (m.organizer_person_id = :me OR m.participant_person_id = :me)
             AND m.state = 'completed' AND m.scheduled_on BETWEEN :previousFrom AND :previousTo) AS previous_held,
         (SELECT COUNT(*) FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id
           WHERE i.kind = 'action_item' AND i.done = 0 AND i.owner_person_id = :me AND ${NOT_CANCELLED_WITH_ME}) AS open_actions,
         (SELECT COUNT(*) FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id
           WHERE i.kind = 'action_item' AND i.done = 0 AND i.owner_person_id = :me AND i.due_on < :today AND ${NOT_CANCELLED_WITH_ME}) AS overdue_actions`,
      { me, today, from: w.from, to: w.to, previousFrom: w.previousFrom, previousTo: w.previousTo },
    ),
    // AT.actions: action items they own that fall due soon, by meeting (never the item's text, which is sealed)
    prepare(
      db,
      `SELECT i.meeting_id, COUNT(*) AS n, MIN(i.due_on) AS first_due, p.id AS other_id, p.display_name AS other_name
         FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id JOIN person p ON ${OTHER_OF_MEETING}
        WHERE i.kind = 'action_item' AND i.done = 0 AND i.owner_person_id = :me AND i.due_on IS NOT NULL AND i.due_on <= :soon
          AND ${NOT_CANCELLED_WITH_ME}
        GROUP BY i.meeting_id ORDER BY first_due, i.meeting_id LIMIT ${LIMITS.meetings}`,
      { me, soon: w.soon },
    ),
    // AT.toGive: open 360 requests that ask them for their view. While an admin views as them, never a request about
    // that admin: who was asked to answer it is what an anonymous request keeps from its subject (as API-260 does)
    prepare(
      db,
      `SELECT r.id, r.title, r.due_on, CASE WHEN r.subject_person_id = :me THEN NULL ELSE sp.display_name END AS subject_name
         FROM ws_feedback_reviewer rv JOIN ws_feedback_request r ON r.id = rv.request_id JOIN person sp ON sp.id = r.subject_person_id
        WHERE rv.reviewer_person_id = :me AND rv.state = 'pending' AND r.state = 'open' AND r.kind = 'request' AND r.subject_person_id <> :viewer
        ORDER BY r.due_on IS NULL, r.due_on, r.created_at, r.id LIMIT ${LIMITS.feedback}`,
      { me, viewer: ctx.viewAs?.adminPersonId ?? '' },
    ),
    // AT.feedbackCounts: requested, received and given in the window and the one before it. "Given" is feedback they
    // gave unasked, what the feedback page's Given tab lists; an answer to a request is counted under To give instead
    prepare(
      db,
      `SELECT
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = :me AND r.kind = 'request'
             AND r.created_at BETWEEN :fromAt AND :toAt) AS requested,
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = :me AND r.kind = 'request'
             AND r.created_at BETWEEN :previousFromAt AND :previousToAt) AS previous_requested,
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.subject_person_id = :me AND r.state = 'released'
             AND r.released_at BETWEEN :fromAt AND :toAt) AS received,
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.subject_person_id = :me AND r.state = 'released'
             AND r.released_at BETWEEN :previousFromAt AND :previousToAt) AS previous_received,
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = :me AND r.kind = 'given'
             AND r.created_at BETWEEN :fromAt AND :toAt) AS given,
         (SELECT COUNT(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = :me AND r.kind = 'given'
             AND r.created_at BETWEEN :previousFromAt AND :previousToAt) AS previous_given`,
      { me, fromAt: w.fromAt, toAt: w.toAt, previousFromAt: w.previousFromAt, previousToAt: w.previousToAt },
    ),
    // AT.review: their review in the latest cycle that has started
    prepare(
      db,
      `SELECT r.id, c.id AS cycle_id, c.name, c.state AS cycle_state, c.self_due_on, r.self_submitted_at, r.final_grade, r.published_at,
              r.acknowledged_at, c.grade_scale_json
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE r.subject_person_id = :me AND c.state <> 'draft'
        ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT 1`,
      { me },
    ),
    // AT.assessments: manager reviews they still owe, by cycle: from the manager step on, one not written is owed whether or not it can still be (the
    // Reviews page's Team tab counts the same, and calls the late ones "Not written")
    prepare(
      db,
      `SELECT c.id, c.name, c.manager_due_on, COUNT(*) AS n
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE r.manager_person_id = :me AND c.state IN ('manager_review', 'calibration') AND r.manager_submitted_at IS NULL
        GROUP BY c.id ORDER BY c.manager_due_on IS NULL, c.manager_due_on, c.id LIMIT 5`,
      { me },
    ),
    // AT.reports: everyone below them
    prepare(
      db,
      `SELECT p.id, p.display_name FROM person p WHERE p.id IN ${REPORTS_OF_ME_SQL} ORDER BY p.display_name, p.id LIMIT ${LIMITS.team}`,
      { me, today },
    ),
    // AT.teamGoals: their goals in the window
    prepare(
      db,
      `SELECT o.owner_person_id, ${GOAL_COLUMNS} FROM ${GOAL_FROM}
        WHERE o.owner_person_id IN ${REPORTS_OF_ME_SQL} AND o.state IN ('active','closed') AND o.period_from <= :to AND o.period_to >= :from
        ORDER BY o.owner_person_id, o.id, k.id LIMIT ${LIMITS.teamGoals}`,
      { me, today, from: w.from, to: w.to },
    ),
    // AT.teamTargets: their active targets in the window, with what the entries add up to today
    prepare(
      db,
      `SELECT t.subject_person_id, ${TARGET_COLUMNS},
         (SELECT COUNT(*) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today) AS n,
         (SELECT COALESCE(SUM(e.value), 0) FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today) AS total,
         (SELECT e.value FROM ws_target_entry e WHERE e.target_id = t.id AND e.entry_on <= :today ORDER BY e.entry_on DESC LIMIT 1) AS latest
         FROM ws_target t
        WHERE t.subject_person_id IN ${REPORTS_OF_ME_SQL} AND t.state = 'active' AND t.period_from <= :to AND t.period_to >= :from
        ORDER BY t.id LIMIT ${LIMITS.teamTargets}`,
      { me, today, from: w.from, to: w.to },
    ),
    // AT.approvals: goals their reports have sent for approval
    prepare(
      db,
      `SELECT COUNT(*) AS n FROM ws_objective o
        WHERE o.state = 'draft' AND o.approval_state = 'submitted' AND o.level = 'individual' AND o.owner_person_id IN ${REPORTS_OF_ME_SQL}`,
      { me, today },
    ),
    // AT.signals: what the getting-started lists tick from, and the admin's set-up figures
    prepare(
      db,
      `SELECT
         (SELECT p.display_name FROM person p WHERE p.id = :me) AS my_name,
         EXISTS (SELECT 1 FROM ws_objective o WHERE o.owner_person_id = :me AND o.state <> 'cancelled') AS has_goal,
         EXISTS (SELECT 1 FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id
                  WHERE (o.owner_person_id = :me OR k.owner_person_id = :me) AND k.state = 'active') AS has_key_result,
         EXISTS (SELECT 1 FROM ws_kr_update u WHERE u.author_person_id = :me) AS has_update,
         EXISTS (SELECT 1 FROM ws_meeting m WHERE ${NOT_CANCELLED_WITH_ME}) AS has_meeting,
         EXISTS (SELECT 1 FROM ws_feedback_reviewer v WHERE v.reviewer_person_id = :me AND v.state = 'submitted' AND v.relationship <> 'self') AS has_feedback,
         EXISTS (SELECT 1 FROM ws_objective o WHERE o.decided_by_person_id = :me) AS has_decision,
         EXISTS (SELECT 1 FROM ws_target t WHERE t.set_by_person_id = :me AND t.subject_person_id <> :me) AS has_target_set,
         (SELECT COUNT(*) FROM reporting_line rl JOIN person p ON p.id = rl.person_id
           WHERE rl.manager_person_id = :me AND ${primaryLine('rl')} AND ${activePerson('p')}) AS direct_reports,
         (SELECT COUNT(*) FROM reporting_line rl JOIN person p ON p.id = rl.person_id
           WHERE rl.manager_person_id = :me AND ${primaryLine('rl')} AND ${activePerson('p')}
             AND EXISTS (SELECT 1 FROM ws_meeting m WHERE m.state <> 'cancelled'
                          AND ((m.organizer_person_id = :me AND m.participant_person_id = rl.person_id)
                            OR (m.participant_person_id = :me AND m.organizer_person_id = rl.person_id)))) AS reports_met,
         (SELECT COUNT(*) FROM person p WHERE ${activePerson('p')}) AS people,
         (SELECT COUNT(*) FROM org_unit u WHERE u.kind = 'department' AND u.archived = 0) AS departments,
         (SELECT COUNT(*) FROM ws_objective o WHERE o.level = 'company' AND o.state <> 'cancelled') AS company_goals,
         (SELECT COUNT(*) FROM ws_objective o WHERE o.level = 'company' AND o.state IN ('active','closed') AND o.period_key = :period) AS period_company_goals,
         EXISTS (SELECT 1 FROM ws_review_cycle c WHERE c.state <> 'draft') AS cycle_started`,
      { me, today, period: quarterOf(w.from) },
    ),
    // AT.prefs: which getting-started lists they hid
    prepare(db, `SELECT p.key, p.value_json FROM ws_pref p WHERE p.person_id = :me AND p.key LIKE 'home.checklist.%' LIMIT 10`, { me }),
    // AT.mineSeriesGoals to AT.companySeriesUpdates: the progress chart's three series (the person's goals, their team's and the company's)
    ...seriesStmts(ctx, w, 'o.owner_person_id = :me', { me }),
    ...seriesStmts(ctx, w, `o.owner_person_id IN ${REPORTS_OF_ME_SQL}`, { me, today }),
    ...seriesStmts(ctx, w, `o.level = 'company'`, {}),
    // AT.targetsMonths and AT.entriesMonths: their targets over the last six months, and the entries of those
    prepare(
      db,
      `SELECT ${TARGET_COLUMNS}, t.state FROM ws_target t
        WHERE t.subject_person_id = :me AND t.period_from <= :monthsTo AND t.period_to >= :monthsFrom AND (t.state = 'active' OR t.period_to < :monthsTo)
        ORDER BY t.period_from DESC, t.metric_name, t.id LIMIT ${LIMITS.targets}`,
      { me, monthsTo: w.monthsTo, monthsFrom: w.monthsFrom },
    ),
    prepare(
      db,
      `SELECT e.target_id, e.entry_on, e.value FROM ws_target_entry e
        WHERE e.target_id IN (SELECT t.id FROM ws_target t WHERE t.subject_person_id = :me AND t.period_from <= :monthsTo AND t.period_to >= :monthsFrom
                                 AND (t.state = 'active' OR t.period_to < :monthsTo))
        ORDER BY e.target_id, e.entry_on LIMIT ${LIMITS.entries}`,
      { me, monthsTo: w.monthsTo, monthsFrom: w.monthsFrom },
    ),
    // AT.heldMonths and AT.receivedMonths: one-on-ones held, and feedback released to them, by calendar month
    prepare(
      db,
      `SELECT substr(m.scheduled_on, 1, 7) AS month, COUNT(*) AS n FROM ws_meeting m
        WHERE (m.organizer_person_id = :me OR m.participant_person_id = :me) AND m.state = 'completed' AND m.scheduled_on BETWEEN :monthsFrom AND :monthsTo
        GROUP BY month LIMIT 12`,
      { me, monthsTo: w.monthsTo, monthsFrom: w.monthsFrom },
    ),
    prepare(
      db,
      `SELECT substr(r.released_at, 1, 7) AS month, COUNT(*) AS n FROM ws_feedback_request r
        WHERE r.subject_person_id = :me AND r.state = 'released' AND r.released_at BETWEEN :monthsFromAt AND :monthsToAt GROUP BY month LIMIT 12`,
      { me, monthsFromAt: w.monthsFromAt, monthsToAt: w.monthsToAt },
    ),
    // AT.cycle: how far the latest started cycle that overlaps the quarter has got (none, for a quarter no cycle covers): counts only. A manager's figures are over the people the Reviews page's Team tab lists (not
    // themselves), anyone else's over their own review, and an admin's over the company's, so "of N" is the same N on every screen
    prepare(
      db,
      `SELECT c.id, c.name, c.state, COUNT(*) AS total, SUM(r.self_submitted_at IS NOT NULL) AS self_done,
              SUM(r.manager_submitted_at IS NOT NULL) AS manager_done, SUM(r.published_at IS NOT NULL) AS published
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE c.id = (SELECT x.id FROM ws_review_cycle x WHERE x.state <> 'draft' AND x.period_from <= :to AND x.period_to >= :from
                       ORDER BY x.period_from DESC, x.created_at DESC, x.id LIMIT 1)
          AND (:admin = 1
            OR (r.subject_person_id <> :me AND r.subject_person_id <> :viewer AND (r.manager_person_id = :me OR r.manager_person_id IN ${REPORTS_OF_ME_SQL}))
            OR (r.subject_person_id = :me AND NOT EXISTS ${REPORTS_OF_ME_SQL}))
        GROUP BY c.id`,
      { me, today, from: w.from, to: w.to, admin: ctx.actor.isAdmin ? 1 : 0, viewer: ctx.viewAs?.adminPersonId ?? '' },
    ),
    // AT.firstJoined: the earliest day anyone joined the workspace (the day their record was made, where none is given), where the period picker's list begins
    prepare(db, `SELECT MIN(COALESCE(joined_on, substr(created_at, 1, 10))) AS first_on FROM person`, {}),
    // AT.nowTargets and AT.nowEntries: their active targets in the quarter that holds today, and the entries of those, whichever quarter is chosen: "Needs your
    // attention" is today's list, so a target behind pace there is one that is behind pace today, not one of the quarter being looked at
    prepare(
      db,
      `SELECT ${TARGET_COLUMNS}, t.state FROM ws_target t WHERE ${NOW_TARGETS}
        ORDER BY t.period_from DESC, t.metric_name, t.id LIMIT ${LIMITS.targets}`,
      nowWindow,
    ),
    prepare(
      db,
      `SELECT e.target_id, e.entry_on, e.value FROM ws_target_entry e
        WHERE e.target_id IN (SELECT t.id FROM ws_target t WHERE ${NOW_TARGETS})
        ORDER BY e.target_id, e.entry_on LIMIT ${LIMITS.entries}`,
      nowWindow,
    ),
  ];
}
