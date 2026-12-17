// API-330's assembly: the rows of one read batch become the dashboard, by the rules in measure.ts and period.ts. No
// query is made here and nothing sealed is read; a person's own drafts, a team's figures and an admin's set-up are each
// built only for the people entitled to see them.
import {
  figureChange,
  meanOfPercents,
  moreAttention,
  needsAttention,
  type WsHome,
  type WsHomeAttention,
  type WsHomeChecklist,
  type WsHomeChecklistAudience,
  type WsTeamAttentionCounts,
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
  type GoalFacts,
  goalProgress,
  meanAchievement,
  meanProgress,
  quarterMonths,
  seriesAnchor,
  monthReadAt,
  monthStart,
  seriesDates,
  standingOf,
  statsAsOf,
  type TargetFacts,
  trendDates,
  type UpdateFacts,
} from './measure.ts';
import { offeredQuarters, periodOf, quarterOf } from './period.ts';
import { teamMembers, teamReads } from '../team/build.ts';
import { type ProgressFacts, progressFacts, progressStmts } from '../okr/data.ts';
import { shiftPeriod } from '../okr/progress.ts';
import { type GoalRecord, goalsFrom, targetOf, withTargets } from './records.ts';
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

/**
 * The mean progress of goals at the end of each of the chart's weeks (`seriesDates`: the quarter's week-ends, the last being the quarter's last day once it
 * is over, else today, whose point is read from where the goals stand now). A quarter that has not begun has no weeks.
 */
function weeklyProgress(goals: readonly GoalFacts[], updates: ReadonlyMap<string, readonly UpdateFacts[]>, weeks: readonly string[], today: string, now: ReadonlyMap<string, number>): (number | null)[] {
  return weeks.map((d) => meanProgress(goals, updates, d === today ? null : (d as IsoDate), now));
}

/** The mean achievement of the person's targets at the end of each month of the quarter (the day the quarter's charts end on, for the last one). */
function monthlyAchievement(targetRows: readonly WsRow[], entryRows: readonly WsRow[], months: readonly string[], today: string): { month: string; achievement: number | null }[] {
  const targets = targetRows.map(targetOf);
  const entries = new Map<string, EntryFacts[]>();
  for (const r of entryRows) {
    const list = entries.get(text(r.target_id)) ?? [];
    list.push({ on: text(r.entry_on), value: num(r.value) });
    entries.set(text(r.target_id), list);
  }
  return months.map((month) => {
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
  // every trend, weekly line and monthly count follows the quarter chosen: weeks and months of that quarter only (none for one that has not begun)
  const anchor = seriesAnchor(period, today);
  const weeks = seriesDates(period, today);
  const months = quarterMonths(period, today);
  const monthsFrom = monthStart(months[0] ?? period.from.slice(0, 7));
  const monthsTo = anchor ?? today;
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
    seriesFrom: weeks[0] ?? today,
    monthsFrom,
    monthsFromAt: istStartUtc(monthsFrom as IsoDate),
    monthsTo,
    monthsToAt: istEndUtc(monthsTo as IsoDate),
  };
  // the team's own reads ride in the same batch (one query), after Home's: the list of who to look at first is made of them
  const home = homeStatements(ctx, window);
  const teamStatements = teamReads(ctx, key);
  // and so do the goals module's progress figures (the quarter's and the last one's), so a goal is the same figure here as on the Goals page
  const read = await wsRead(ctx, [...home, ...teamStatements, ...progressStmts(ctx, key, shiftPeriod(key, -1)?.key ?? key)]);
  const at = (index: number): readonly WsRow[] => read[index] ?? [];
  const teamAt = (index: number): readonly WsRow[] => read[home.length + index] ?? [];
  const figures: ProgressFacts = progressFacts((index) => read[home.length + teamStatements.length + index] ?? []);

  // ---- goals ----
  const records = withTargets(goalsFrom(at(AT.goals)), figures);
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
  const now = meanProgress(current, updates, null, figures.now);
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
    progressChange: figureChange(now, then),
    trend: asTrend(anchor === null ? [] : trendDates(anchor as IsoDate).map((d) => meanProgress(current, updates, d === today ? null : d, figures.now))),
    series: {
      weeks,
      mine: weeklyProgress(withTargets(goalsFrom(at(AT.mineSeriesGoals)), figures).filter(inWindow), updatesOf(at(AT.mineSeriesUpdates)), weeks, today, figures.now),
      compare: null,
    },
    top: [...current]
      .sort((a, b) => GOAL_STATES_TOP(a) - GOAL_STATES_TOP(b) || b.weight - a.weight || a.title.localeCompare(b.title))
      .slice(0, 3)
      .map((g) => ({
        id: g.id,
        title: g.title,
        progress: Math.round(goalProgress(g, updates, null, figures.now) ?? 0),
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
  // "Needs your attention" is today's list in any quarter: its behind-pace targets are those of the quarter that holds today
  const behindToday =
    key === quarterOf(today)
      ? standingsNow
      : (() => {
          const nowEntries = new Map<string, EntryFacts[]>();
          for (const r of at(AT.nowEntries)) {
            const list = nowEntries.get(text(r.target_id)) ?? [];
            list.push({ on: text(r.entry_on), value: num(r.value) });
            nowEntries.set(text(r.target_id), list);
          }
          return at(AT.nowTargets)
            .map((r) => targetOf(r))
            .map((t) => ({ target: t, standing: standingOf(t, statsAsOf(nowEntries.get(t.id) ?? [], today), today) }));
        })();
  const averageNow = meanAchievement(standingsNow.map((s) => s.standing));
  const averageThen = meanAchievement(standingsThen);
  const targets: WsHome['targets'] = {
    total: currentTargets.length,
    behind: standingsNow.filter((s) => s.standing.pace === 'behind').length,
    averageAchievement: averageNow,
    previousTotal: previousTargets.length,
    previousBehind: previousTargets.length === 0 ? null : standingsThen.filter((s) => s.pace === 'behind').length,
    achievementChange: averageNow === null || averageThen === null ? null : averageNow - averageThen,
    byMonth: monthlyAchievement(at(AT.targetsMonths), at(AT.entriesMonths), months, anchor ?? today),
    trend: asTrend(
      anchor === null
        ? []
        : trendDates(anchor as IsoDate).map((d) => meanAchievement(currentTargets.filter((t) => t.periodFrom <= d).map((t) => standingAt(t, d)))),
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
    heldByMonth: byMonth(at(AT.heldMonths), months),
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
    receivedByMonth: byMonth(at(AT.receivedMonths), months),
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
    ? { kind: 'team', values: weeklyProgress(withTargets(goalsFrom(at(AT.teamSeriesGoals)), figures).filter(inWindow), updatesOf(at(AT.teamSeriesUpdates)), goals.series.weeks, today, figures.now) }
    : { kind: 'company', values: weeklyProgress(withTargets(goalsFrom(at(AT.companySeriesGoals)), figures).filter(inWindow), updatesOf(at(AT.companySeriesUpdates)), goals.series.weeks, today, figures.now) };
  let team: WsHome['team'] = null;
  if (isManager) {
    const teamGoals = goalsFrom(at(AT.teamGoals));
    const progressOf = (g: GoalRecord): number => Math.round(goalProgress(g, new Map(), null, figures.now) ?? 0);
    // The reports to look at first are My team's: who needs a look, and in what order, is the contract's one rule (`attentionKinds`), the one the team page's
    // table and drawer and a person's page use, over the same counts, so Home never lists someone the drawer says needs nothing, nor the other way round.
    // The list shows each person's figures, so it follows the quarter chosen as My team does: in the running quarter it is that rule over today's counts; in
    // another one it is the people with a goal at risk or off track, or a target behind pace, in that quarter (the to-do kinds, a check-in or a review
    // that is late, are today's and are left to "Needs your attention"), and a quarter with no such person has none to list.
    const { members, quarter, each } = teamMembers(ctx, key, teamAt, figures);
    const running = key === quarterOf(today);
    const reasons = (member: (typeof members)[number]): WsTeamAttentionCounts => {
      if (running) return member.attention;
      const figures = each.get(member.person.id);
      return { checkinsOverdue: 0, goalsNotUpdated: 0, reviewsWaiting: 0, actionsOverdue: 0, goalsAtRisk: figures?.goalsAtRisk ?? 0, targetsBehind: figures?.targetsBehind ?? 0 };
    };
    const people = members
      .map((member) => ({ member, counts: reasons(member) }))
      .filter(({ counts }) => needsAttention(counts))
      .sort((a, b) => moreAttention(a.counts, b.counts) || a.member.person.displayName.localeCompare(b.member.person.displayName))
      .slice(0, 6)
      .map(({ member, counts }) => ({
        person: { id: member.person.id, displayName: member.person.displayName },
        goals: member.goals,
        averageProgress: member.goalProgress,
        targetsBehind: each.get(member.person.id)?.targetsBehind ?? 0,
        attention: counts,
      }));
    team = {
      reports: reportRows.length,
      averageProgress: meanOfPercents(teamGoals.map(progressOf)),
      // the summary follows the quarter chosen, as the average beside it does: the goals at risk or off track and the targets behind pace of that quarter
      goalsAtRisk: quarter.goalsAtRisk,
      targetsBehind: quarter.targetsBehind,
      approvalsWaiting,
      assessmentsWaiting: assessmentRows.reduce((sum, r) => sum + num(r.n), 0),
      people,
    };
  }

  // ---- set-up and the getting-started lists ----
  const s = at(AT.signals)[0] ?? {};
  const isAdmin = ctx.actor.isAdmin;
  const setup: WsHome['setup'] = isAdmin
    ? {
        people: num(s.people),
        departments: num(s.departments),
        // both follow the quarter chosen, as the cards on the screen do: the company goals that quarter lists (what the link opens), and the state of the cycle the
        // Review cycle card shows for it (none for a quarter no started cycle covers; a closed one is "finished", any other started one is "active")
        companyGoals: num(s.period_company_goals),
        reviewCycleStarted: cycleRow !== undefined,
        reviewCycleActive: cycleRow !== undefined && text(cycleRow.state) !== 'closed',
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
        behindToday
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
