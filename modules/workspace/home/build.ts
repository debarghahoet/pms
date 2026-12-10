// API-330's assembly: the rows of one read batch become the dashboard, by the rules in measure.ts and period.ts. No
// query is made here and nothing sealed is read; a person's own drafts, a team's figures and an admin's set-up are each
// built only for the people entitled to see them.
import {
  type WsHome,
  type WsHomeAttention,
  type WsHomeChecklist,
  type WsHomeChecklistAudience,
  WS_HOME_ATTENTION_MAX,
  WS_HOME_CHECKLIST_STEPS,
  WS_HOME_SOON_DAYS,
  WS_HOME_STALE_DAYS,
} from '@pms/contracts/api';
import { addDays, addMs, type IsoDate, istClock, istEndUtc, istStartUtc } from '@pms/platform/time';
import { isViewOnly, type WsContext, wsRead, type WsRow } from '../core/index.ts';
import {
  asTrend,
  type EntryFacts,
  type EntryStats,
  type GoalFacts,
  goalProgress,
  meanAchievement,
  meanProgress,
  monthKeys,
  monthReadAt,
  monthStart,
  NO_ENTRIES,
  seriesDates,
  standingOf,
  statsAsOf,
  type TargetFacts,
  trendDates,
  type UpdateFacts,
} from './measure.ts';
import { offeredQuarters, periodOf } from './period.ts';
import { AT, homeStatements, type Window } from './read.ts';

const DAY_MS = 86_400_000;
const text = (v: unknown): string => String(v);
const nullableText = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v ?? 0);
const flag = (v: unknown): boolean => num(v) === 1;

/**
 * Whether the Worker can send mail, so adding a person can send an invitation: the five SMTP values, or the four the mail
 * API needs (the people module chooses SMTP first; either one means a sender exists).
 */
export function canSendInvitations(env: Readonly<Record<string, unknown>>): boolean {
  const present = (value: unknown): boolean => (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== '' && !String(value).startsWith('<');
  const smtp = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USERNAME', 'SMTP_PASSWORD', 'MAIL_FROM'].every((key) => present(env[key]));
  return smtp || ['GMAIL_SENDER', 'GMAIL_REFRESH_TOKEN', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'].every((key) => present(env[key]));
}

export interface GoalRecord extends GoalFacts {
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly ownerId: string;
}

/** The goal rows (one a key result) as goals with their key results, in the order they came. */
export function goalsFrom(rows: readonly WsRow[]): GoalRecord[] {
  const byId = new Map<string, { goal: Omit<GoalRecord, 'keyResults'>; keyResults: GoalFacts['keyResults'][number][] }>();
  for (const r of rows) {
    const id = text(r.id);
    let entry = byId.get(id);
    if (entry === undefined) {
      entry = {
        goal: {
          id,
          title: nullableText(r.title) ?? '',
          status: r.status as GoalFacts['status'],
          closed: r.state === 'closed',
          weight: num(r.weight),
          createdAt: text(r.created_at),
          periodFrom: nullableText(r.period_from) ?? '',
          periodTo: nullableText(r.period_to) ?? '',
          ownerId: nullableText(r.owner_person_id) ?? '',
        },
        keyResults: [],
      };
      byId.set(id, entry);
    }
    if (r.kr_id !== null && r.kr_id !== undefined) {
      entry.keyResults.push({
        id: text(r.kr_id),
        metric: text(r.metric),
        start: num(r.start_value),
        target: num(r.target_value),
        current: num(r.current_value),
        weight: num(r.kr_weight),
        createdAt: text(r.kr_created_at),
      });
    }
  }
  return [...byId.values()].map((e) => ({ ...e.goal, keyResults: e.keyResults }));
}

export const targetOf = (r: WsRow): TargetFacts => ({
  id: text(r.id),
  metricName: text(r.metric_name),
  periodLabel: text(r.period_label),
  periodFrom: text(r.period_from),
  periodTo: text(r.period_to),
  targetValue: num(r.target_value),
  direction: r.direction as TargetFacts['direction'],
  aggregation: r.aggregation as TargetFacts['aggregation'],
});

const STATUS_RANK = { off_track: 0, at_risk: 1, on_track: 2 } as const;
const GOAL_STATES_TOP = (g: GoalFacts): number => (g.closed ? 3 : STATUS_RANK[g.status]);

/** The label of a grade key in a cycle's scale, or null when the scale does not read or does not hold it. */
function gradeLabel(scaleJson: unknown, key: string): string | null {
  try {
    const scale: unknown = JSON.parse(text(scaleJson));
    if (!Array.isArray(scale)) return null;
    const found = scale.find((g: unknown) => typeof g === 'object' && g !== null && (g as { key?: unknown }).key === key) as { label?: unknown } | undefined;
    return typeof found?.label === 'string' ? found.label : null;
  } catch {
    return null;
  }
}

const mean = (values: readonly number[]): number | null => (values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length));

/** The order attention items are shown in when they are equally urgent. */
const KIND_ORDER: readonly WsHomeAttention['kind'][] = [
  'self_review',
  'review_acknowledge',
  'assessments_waiting',
  'approvals_waiting',
  'feedback_to_give',
  'action_items_due',
  'key_result_stale',
  'target_behind',
  'goal_returned',
  'meeting_soon',
];

/** At most this many of a kind are listed one by one; more are grouped into one item that opens their list. */
const SINGLES = 3;

function attentionList(items: readonly WsHomeAttention[], today: string): WsHomeAttention[] {
  const overdue = (i: WsHomeAttention): number => (i.dueOn !== null && i.dueOn < today ? 0 : 1);
  return [...items]
    .sort(
      (a, b) =>
        overdue(a) - overdue(b) ||
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'),
    )
    .slice(0, WS_HOME_ATTENTION_MAX);
}

/** Items of one kind: each on its own when there are few, else one grouped item with the earliest date. */
function singlesOrGroup(
  kind: WsHomeAttention['kind'],
  entries: readonly { id: string; title: string | null; detail: string | null; dueOn: string | null; count?: number }[],
): WsHomeAttention[] {
  if (entries.length === 0) return [];
  if (entries.length <= SINGLES) return entries.map((e) => ({ kind, id: e.id, title: e.title, detail: e.detail, dueOn: e.dueOn, count: e.count ?? 1 }));
  const dates = entries.map((e) => e.dueOn).filter((d): d is string => d !== null).sort();
  return [{ kind, id: null, title: null, detail: null, dueOn: dates[0] ?? null, count: entries.reduce((sum, e) => sum + (e.count ?? 1), 0) }];
}

/** Key-result updates by key result, oldest first, from rows read newest first. */
function updatesOf(rows: readonly WsRow[]): Map<string, UpdateFacts[]> {
  const map = new Map<string, UpdateFacts[]>();
  for (const r of [...rows].reverse()) {
    const list = map.get(text(r.key_result_id)) ?? [];
    list.push({ value: num(r.value), createdAt: text(r.created_at) });
    map.set(text(r.key_result_id), list);
  }
  return map;
}

/** The mean progress of goals at the end of each of the chart's weeks (today's point from where the goals stand now). */
function weeklyProgress(goals: readonly GoalFacts[], updates: ReadonlyMap<string, readonly UpdateFacts[]>, today: string): (number | null)[] {
  return seriesDates(today as IsoDate).map((d) => meanProgress(goals, updates, d === today ? null : d));
}

/** The mean achievement of the person's targets at the end of each month (today, for the current one). */
function monthlyAchievement(targetRows: readonly WsRow[], entryRows: readonly WsRow[], today: string): { month: string; achievement: number | null }[] {
  const targets = targetRows.map(targetOf);
  const entries = new Map<string, EntryFacts[]>();
  for (const r of entryRows) {
    const list = entries.get(text(r.target_id)) ?? [];
    list.push({ on: text(r.entry_on), value: num(r.value) });
    entries.set(text(r.target_id), list);
  }
  return monthKeys(today).map((month) => {
    const asOf = monthReadAt(month, today);
    const live = targets.filter((t) => t.periodFrom <= asOf && t.periodTo >= monthStart(month));
    return { month, achievement: meanAchievement(live.map((t) => standingOf(t, statsAsOf(entries.get(t.id) ?? [], asOf), asOf))) };
  });
}

/** The latest cycle's counts as the contract's cycle. */
function cycleOf(row: WsRow, scope: 'company' | 'team' | 'self'): NonNullable<WsHome['cycle']> {
  return {
    cycleId: text(row.id),
    name: text(row.name),
    scope,
    total: num(row.total),
    selfDone: num(row.self_done),
    managerDone: num(row.manager_done),
    published: num(row.published),
  };
}

/** A count by month for each of the months, zero where the read had none. */
function byMonth(rows: readonly WsRow[], months: readonly string[]): { month: string; count: number }[] {
  const counts = new Map(rows.map((r) => [text(r.month), num(r.n)]));
  return months.map((month) => ({ month, count: counts.get(month) ?? 0 }));
}

/** The dashboard for quarter `key` (a valid one that is not after today; the endpoint has checked). */
export async function buildHome(ctx: WsContext, key: string): Promise<WsHome> {
  const today = ctx.today;
  const viewOnly = isViewOnly(ctx);
  const period = periodOf(key);
  const window: Window = {
    from: period.from,
    to: period.to,
    previousFrom: period.previousFrom,
    previousTo: period.previousTo,
    fromAt: istStartUtc(period.from as IsoDate),
    toAt: istEndUtc(period.to as IsoDate),
    previousFromAt: istStartUtc(period.previousFrom as IsoDate),
    previousToAt: istEndUtc(period.previousTo as IsoDate),
    soon: addDays(today, WS_HOME_SOON_DAYS),
    staleBefore: addMs(ctx.now, -WS_HOME_STALE_DAYS * DAY_MS),
    seriesFrom: seriesDates(today)[0] ?? today,
    monthsFrom: monthStart(monthKeys(today)[0] ?? today.slice(0, 7)),
    monthsFromAt: istStartUtc(monthStart(monthKeys(today)[0] ?? today.slice(0, 7)) as IsoDate),
  };
  const read = await wsRead(ctx, homeStatements(ctx, window));
  const at = (index: number): readonly WsRow[] => read[index] ?? [];

  // ---- goals ----
  const records = goalsFrom(at(AT.goals));
  const updates = new Map<string, UpdateFacts[]>();
  for (const r of [...at(AT.updates)].reverse()) {
    const list = updates.get(text(r.key_result_id)) ?? [];
    list.push({ value: num(r.value), createdAt: text(r.created_at) });
    updates.set(text(r.key_result_id), list);
  }
  // The window's goals: the tile, its trend and the chart's lines all read this one set, so the chart's last point is the
  // tile's figure and a closed goal of an earlier window never pulls the line down at the boundary.
  const inWindow = (g: { periodFrom: string; periodTo: string }): boolean => g.periodTo >= period.from && g.periodFrom <= period.to;
  const current = records.filter(inWindow);
  const previous = records.filter((g) => g.periodTo >= period.previousFrom && g.periodFrom <= period.previousTo);
  // "vs last quarter" compares like with like, as the Goals page does: this window's mean progress now against the last
  // window's goals' mean progress when that window ended (not the same goals' growth since then).
  const now = meanProgress(current, updates, null);
  const then = meanProgress(previous, updates, period.previousTo as IsoDate);
  const draftRows = at(AT.drafts);
  const goals: WsHome['goals'] = {
    total: current.length,
    onTrack: current.filter((g) => !g.closed && g.status === 'on_track').length,
    atRisk: current.filter((g) => !g.closed && g.status === 'at_risk').length,
    offTrack: current.filter((g) => !g.closed && g.status === 'off_track').length,
    closed: current.filter((g) => g.closed).length,
    averageProgress: now,
    previousTotal: previous.length,
    progressChange: now === null || then === null ? null : now - then,
    trend: asTrend(trendDates(today).map((d) => meanProgress(current, updates, d === today ? null : d))),
    series: {
      weeks: seriesDates(today),
      mine: weeklyProgress(goalsFrom(at(AT.mineSeriesGoals)).filter(inWindow), updatesOf(at(AT.mineSeriesUpdates)), today),
      compare: null,
    },
    top: [...current]
      .sort((a, b) => GOAL_STATES_TOP(a) - GOAL_STATES_TOP(b) || b.weight - a.weight || a.title.localeCompare(b.title))
      .slice(0, 3)
      .map((g) => ({
        id: g.id,
        title: g.title,
        progress: Math.round(goalProgress(g, updates, null) ?? 0),
        status: g.status,
        closed: g.closed,
        keyResults: g.keyResults.length,
      })),
    drafts: {
      total: draftRows.length,
      returned: draftRows.filter((r) => r.approval_state === 'returned').length,
      items: draftRows.slice(0, 3).map((r) => ({ id: text(r.id), title: text(r.title), state: r.approval_state === 'returned' ? 'returned' : 'draft' })),
    },
  };

  // ---- targets ----
  const targetRows = at(AT.targets);
  const entriesByTarget = new Map<string, EntryFacts[]>();
  for (const r of at(AT.entries)) {
    const list = entriesByTarget.get(text(r.target_id)) ?? [];
    list.push({ on: text(r.entry_on), value: num(r.value) });
    entriesByTarget.set(text(r.target_id), list);
  }
  const facts = targetRows.map((r) => ({ target: targetOf(r), state: text(r.state) }));
  const currentTargets = facts.filter((f) => f.state === 'active' && f.target.periodTo >= period.from).map((f) => f.target);
  const previousTargets = facts.filter((f) => f.target.periodTo >= period.previousFrom && f.target.periodFrom <= period.previousTo).map((f) => f.target);
  const standingAt = (t: TargetFacts, asOf: string) => standingOf(t, statsAsOf(entriesByTarget.get(t.id) ?? [], asOf), asOf);
  const standingsNow = currentTargets.map((t) => ({ target: t, standing: standingAt(t, today) }));
  const standingsThen = previousTargets.map((t) => standingAt(t, period.previousTo));
  const averageNow = meanAchievement(standingsNow.map((s) => s.standing));
  const averageThen = meanAchievement(standingsThen);
  const targets: WsHome['targets'] = {
    total: currentTargets.length,
    behind: standingsNow.filter((s) => s.standing.pace === 'behind').length,
    averageAchievement: averageNow,
    previousTotal: previousTargets.length,
    previousBehind: previousTargets.length === 0 ? null : standingsThen.filter((s) => s.pace === 'behind').length,
    achievementChange: averageNow === null || averageThen === null ? null : averageNow - averageThen,
    byMonth: monthlyAchievement(at(AT.targetsMonths), at(AT.entriesMonths), today),
    trend: asTrend(
      trendDates(today).map((d) =>
        meanAchievement(currentTargets.filter((t) => t.periodFrom <= d).map((t) => standingAt(t, d))),
      ),
    ),
    top: [...standingsNow]
      .sort(
        (a, b) =>
          Number(b.standing.pace === 'behind') - Number(a.standing.pace === 'behind') ||
          a.standing.achievement - b.standing.achievement ||
          a.target.metricName.localeCompare(b.target.metricName),
      )
      .slice(0, 3)
      .map((s) => ({
        id: s.target.id,
        metricName: s.target.metricName,
        periodLabel: s.target.periodLabel,
        achievement: s.standing.achievement,
        pace: s.standing.pace,
      })),
  };

  // ---- one-on-ones and feedback ----
  const meetingRows = at(AT.meetings);
  const counts = at(AT.meetingCounts)[0] ?? {};
  const oneOnOnes: WsHome['oneOnOnes'] = {
    upcoming: meetingRows.slice(0, 3).map((r) => ({
      id: text(r.id),
      with: { id: text(r.other_id), displayName: text(r.other_name) },
      scheduledOn: text(r.scheduled_on),
      startTime: nullableText(r.start_time),
    })),
    held: num(counts.held),
    previousHeld: num(counts.previous_held),
    openActions: num(counts.open_actions),
    overdueActions: num(counts.overdue_actions),
    heldByMonth: byMonth(at(AT.heldMonths), monthKeys(today)),
  };
  const toGiveRows = at(AT.toGive);
  const fb = at(AT.feedbackCounts)[0] ?? {};
  const feedback: WsHome['feedback'] = {
    requested: num(fb.requested),
    previousRequested: num(fb.previous_requested),
    toGive: toGiveRows.length,
    received: num(fb.received),
    previousReceived: num(fb.previous_received),
    // what someone wrote about others is not shown to an admin looking in
    given: viewOnly ? null : num(fb.given),
    previousGiven: viewOnly ? null : num(fb.previous_given),
    receivedByMonth: byMonth(at(AT.receivedMonths), monthKeys(today)),
  };

  // ---- review ----
  const reviewRow = at(AT.review)[0];
  let review: WsHome['review'] = null;
  if (reviewRow !== undefined) {
    const published = reviewRow.published_at !== null;
    const next: NonNullable<WsHome['review']>['next'] = published
      ? reviewRow.acknowledged_at === null && reviewRow.cycle_state === 'published'
        ? 'acknowledge'
        : 'done'
      : reviewRow.cycle_state === 'self_review' && reviewRow.self_submitted_at === null
        ? 'write_self'
        : 'wait';
    review = {
      cycleId: text(reviewRow.cycle_id),
      reviewId: text(reviewRow.id),
      cycleName: text(reviewRow.name),
      cycleState: reviewRow.cycle_state as NonNullable<WsHome['review']>['cycleState'],
      selfDueOn: nullableText(reviewRow.self_due_on),
      selfSubmitted: reviewRow.self_submitted_at !== null,
      next,
      grade: published && reviewRow.final_grade !== null ? gradeLabel(reviewRow.grade_scale_json, text(reviewRow.final_grade)) : null,
    };
  }

  // ---- the team, for a manager ----
  const reportRows = at(AT.reports);
  const isManager = reportRows.length > 0;
  const assessmentRows = at(AT.assessments);
  const approvalsWaiting = num(at(AT.approvals)[0]?.n);
  const cycleRow = at(AT.cycle)[0];
  // the chart's second line: the team's goals for a manager, else the company's
  goals.series.compare = isManager
    ? { kind: 'team', values: weeklyProgress(goalsFrom(at(AT.teamSeriesGoals)).filter(inWindow), updatesOf(at(AT.teamSeriesUpdates)), today) }
    : { kind: 'company', values: weeklyProgress(goalsFrom(at(AT.companySeriesGoals)).filter(inWindow), updatesOf(at(AT.companySeriesUpdates)), today) };
  let team: WsHome['team'] = null;
  if (isManager) {
    const teamGoals = goalsFrom(at(AT.teamGoals));
    const progressOf = (g: GoalRecord): number => goalProgress(g, new Map(), null) ?? 0;
    const behindBy = new Map<string, number>();
    for (const r of at(AT.teamTargets)) {
      const stats: EntryStats = num(r.n) === 0 ? NO_ENTRIES : { count: num(r.n), total: num(r.total), latest: r.latest === null ? null : num(r.latest) };
      if (standingOf(targetOf(r), stats, today).pace === 'behind') {
        behindBy.set(text(r.subject_person_id), (behindBy.get(text(r.subject_person_id)) ?? 0) + 1);
      }
    }
    const people = reportRows.map((r) => {
      const own = teamGoals.filter((g) => g.ownerId === text(r.id));
      return {
        person: { id: text(r.id), displayName: text(r.display_name) },
        goals: own.length,
        averageProgress: mean(own.map(progressOf)),
        targetsBehind: behindBy.get(text(r.id)) ?? 0,
      };
    });
    team = {
      reports: reportRows.length,
      averageProgress: mean(teamGoals.map(progressOf)),
      goalsAtRisk: teamGoals.filter((g) => !g.closed && g.status !== 'on_track').length,
      targetsBehind: [...behindBy.values()].reduce((a, b) => a + b, 0),
      approvalsWaiting,
      assessmentsWaiting: assessmentRows.reduce((sum, r) => sum + num(r.n), 0),
      people: [...people]
        .sort(
          (a, b) =>
            b.targetsBehind - a.targetsBehind ||
            (a.averageProgress ?? -1) - (b.averageProgress ?? -1) ||
            a.person.displayName.localeCompare(b.person.displayName),
        )
        .slice(0, 6),
    };
  }

  // ---- set-up and the getting-started lists ----
  const s = at(AT.signals)[0] ?? {};
  const isAdmin = ctx.actor.isAdmin;
  const setup: WsHome['setup'] = isAdmin
    ? {
        people: num(s.people),
        departments: num(s.departments),
        companyGoals: num(s.company_goals),
        reviewCycleStarted: flag(s.cycle_started),
        reviewCycleActive: flag(s.cycle_active),
        canInvite: canSendInvitations(ctx.env),
      }
    : null;
  const hidden = new Set<string>();
  for (const r of at(AT.prefs)) {
    try {
      const value = JSON.parse(text(r.value_json)) as { dismissed?: unknown } | null;
      if (value?.dismissed === true) hidden.add(text(r.key).replace('home.checklist.', ''));
    } catch {
      // a value that does not read counts as not hidden
    }
  }
  const directReports = num(s.direct_reports);
  const done: Record<string, boolean> = {
    first_goal: flag(s.has_goal),
    key_result: flag(s.has_key_result),
    progress_update: flag(s.has_update),
    one_on_one: flag(s.has_meeting),
    feedback: flag(s.has_feedback),
    approve_goal: flag(s.has_decision),
    set_target: flag(s.has_target_set),
    meet_reports: directReports > 0 && num(s.reports_met) >= directReports,
    add_people: num(s.people) > 1,
    departments: num(s.departments) > 0,
    company_goal: num(s.company_goals) > 0,
    review_cycle: flag(s.cycle_started),
  };
  const list = (audience: WsHomeChecklistAudience): WsHomeChecklist => ({
    audience,
    dismissed: hidden.has(audience),
    steps: WS_HOME_CHECKLIST_STEPS[audience].map((id) => ({
      id,
      done: done[id] === true,
      progress: id === 'meet_reports' ? { done: Math.min(num(s.reports_met), directReports), total: directReports } : null,
    })),
  });
  // the lists are for acting on: an admin looking in is shown none
  const checklists: WsHomeChecklist[] = viewOnly ? [] : [list('everyone'), ...(isManager ? [list('manager')] : []), ...(isAdmin ? [list('admin')] : [])];

  // ---- what needs the person ----
  const soonMeetings = meetingRows.filter((r) => text(r.scheduled_on) <= window.soon);
  const attention = attentionList(
    [
      ...singlesOrGroup(
        'feedback_to_give',
        toGiveRows.map((r) => ({ id: text(r.id), title: text(r.title), detail: nullableText(r.subject_name), dueOn: nullableText(r.due_on) })),
      ),
      ...(review !== null && review.next === 'write_self'
        ? [{ kind: 'self_review' as const, id: review.reviewId, title: review.cycleName, detail: null, dueOn: review.selfDueOn, count: 1 }]
        : []),
      ...(review !== null && review.next === 'acknowledge'
        ? [{ kind: 'review_acknowledge' as const, id: review.reviewId, title: review.cycleName, detail: null, dueOn: null, count: 1 }]
        : []),
      ...(assessmentRows.length > 0
        ? [
            {
              kind: 'assessments_waiting' as const,
              id: assessmentRows.length === 1 ? text(assessmentRows[0]?.id) : null,
              title: assessmentRows.length === 1 ? text(assessmentRows[0]?.name) : null,
              detail: null,
              dueOn: nullableText(assessmentRows[0]?.manager_due_on),
              count: assessmentRows.reduce((sum, r) => sum + num(r.n), 0),
            },
          ]
        : []),
      ...singlesOrGroup(
        'key_result_stale',
        at(AT.stale).map((r) => ({ id: text(r.objective_id), title: text(r.title), detail: text(r.objective_title), dueOn: null })),
      ),
      ...singlesOrGroup(
        'target_behind',
        standingsNow
          .filter((x) => x.standing.pace === 'behind')
          .map((x) => ({ id: x.target.id, title: x.target.metricName, detail: x.target.periodLabel, dueOn: x.target.periodTo })),
      ),
      ...singlesOrGroup(
        'action_items_due',
        at(AT.actions).map((r) => ({ id: text(r.meeting_id), title: null, detail: text(r.other_name), dueOn: text(r.first_due), count: num(r.n) })),
      ),
      ...singlesOrGroup(
        'meeting_soon',
        soonMeetings.map((r) => ({ id: text(r.id), title: null, detail: text(r.other_name), dueOn: text(r.scheduled_on) })),
      ),
      ...(approvalsWaiting > 0 ? [{ kind: 'approvals_waiting' as const, id: null, title: null, detail: null, dueOn: null, count: approvalsWaiting }] : []),
      ...(goals.drafts.returned > 0
        ? singlesOrGroup(
            'goal_returned',
            draftRows.filter((r) => r.approval_state === 'returned').map((r) => ({ id: text(r.id), title: text(r.title), detail: null, dueOn: null })),
          )
        : []),
    ],
    today,
  );

  const minute = istClock(ctx.now).minuteOfDay;
  return {
    today,
    greeting: minute < 12 * 60 ? 'morning' : minute < 17 * 60 ? 'afternoon' : 'evening',
    me: { id: ctx.actor.personId, displayName: nullableText(s.my_name) ?? 'You' },
    period,
    periods: offeredQuarters(nullableText(at(AT.firstJoined)[0]?.first_on), today),
    isManager,
    isAdmin,
    attention,
    goals,
    targets,
    oneOnOnes,
    feedback,
    review,
    cycle: cycleRow === undefined ? null : cycleOf(cycleRow, ctx.actor.isAdmin ? 'company' : isManager ? 'team' : 'self'),
    team,
    setup,
    checklists,
  };
}
