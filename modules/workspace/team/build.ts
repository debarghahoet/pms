// API-360's and API-361's assembly: the rows of one read batch become the team's dashboard, or one person's page, by Home's
// own rules (home/measure.ts: goal progress, target standing, the weekly series; home/period.ts: the quarter). No query is made
// here. Every figure of a person is worked out from the same rows whether it is read for the team or for the person, so the
// two agree with each other and with Home.
import {
  attentionKinds,
  figureChange,
  moreAttention,
  needsAttention,
  type WsTeam,
  type WsTeamAttentionCounts,
  type WsTeamAttentionItem,
  type WsTeamMember,
  type WsTeamPerson,
  WS_TEAM_ATTENTION_MAX,
  WS_TEAM_GOALS_MAX,
  WS_TEAM_MEETINGS_MAX,
  WS_TEAM_TARGETS_MAX,
  type WsHomePeriod,
} from '@pms/contracts/api';
import type { WsInsightsReviewStage } from '@pms/contracts/api';
import { type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { toPerson, type Stmt, type WsContext, wsRead, type WsRow } from '../core/index.ts';
import { type GoalRecord, goalsFrom, targetOf, withTargets } from '../home/records.ts';
import { type ProgressFacts, progressFacts, progressStmts } from '../okr/data.ts';
import { shiftPeriod } from '../okr/progress.ts';
import {
  type EntryStats,
  elapsedOf,
  goalProgress,
  meanAchievement,
  meanProgress,
  seriesAnchor,
  NO_ENTRIES,
  seriesDates,
  standingOf,
  type TargetFacts,
  type TargetStanding,
  type UpdateFacts,
} from '../home/measure.ts';
import { offeredQuarters, periodOf, quarterOf } from '../home/period.ts';
import { gradeRef, scaleOf } from '../reviews/read.ts';
import { AT, type Scope, teamStatements, type TeamWindow } from './read.ts';

const text = (v: unknown): string => String(v);
const nullableText = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v ?? 0);
const NO_UPDATES: ReadonlyMap<string, readonly UpdateFacts[]> = new Map();

/** Rows grouped by a column. */
function groupBy(rows: readonly WsRow[], column: string): Map<string, WsRow[]> {
  const out = new Map<string, WsRow[]>();
  for (const row of rows) {
    const key = text(row[column]);
    const list = out.get(key);
    if (list === undefined) out.set(key, [row]);
    else list.push(row);
  }
  return out;
}

const inWindow = (g: { periodFrom: string; periodTo: string }, from: string, to: string): boolean => g.periodTo >= from && g.periodFrom <= to;

/** The quarter's goals (and the last quarter's), and how they stand: the figures of Home's goals block, over any set of goals. */
function goalFigures(records: readonly GoalRecord[], previousUpdates: ReadonlyMap<string, readonly UpdateFacts[]>, now: ReadonlyMap<string, number>, period: WsHomePeriod) {
  const current = records.filter((g) => inWindow(g, period.from, period.to));
  const previous = records.filter((g) => inWindow(g, period.previousFrom, period.previousTo));
  // every goal of the quarter is the figure the Goals page gives it (the goals module's progress, rolled up); last quarter's are read as they stood when it ended
  const average = meanProgress(current, NO_UPDATES, null, now);
  const before = meanProgress(previous, previousUpdates, period.previousTo as IsoDate);
  return {
    current,
    total: current.length,
    // by the status a goal has, or closed with: as the Goals page counts them, so the figures of a closed quarter agree with it
    onTrack: current.filter((g) => g.status === 'on_track').length,
    atRisk: current.filter((g) => g.status === 'at_risk').length,
    offTrack: current.filter((g) => g.status === 'off_track').length,
    // only the open ones need a look (the attention counts), a closed goal is done
    openAtRisk: current.filter((g) => !g.closed && g.status === 'at_risk').length,
    openOffTrack: current.filter((g) => !g.closed && g.status === 'off_track').length,
    closed: current.filter((g) => g.closed).length,
    averageProgress: average,
    previousTotal: previous.length,
    progressChange: figureChange(average, before),
  };
}

const statsOf = (r: WsRow, prefix: '' | 'prev_'): EntryStats =>
  num(r[`${prefix}n`]) === 0 ? NO_ENTRIES : { count: num(r[`${prefix}n`]), total: num(r[`${prefix}total`]), latest: r[`${prefix}latest`] === null ? null : num(r[`${prefix}latest`]) };

interface TargetEntry {
  readonly target: TargetFacts;
  readonly standing: TargetStanding;
}

/** The quarter's targets and the last quarter's, and how they stand: the figures of Home's targets block, over any set of targets. */
function targetFigures(rows: readonly WsRow[], period: WsHomePeriod, today: string) {
  // as Home reads them: standing as of today for this quarter's active targets, and as of the day the last quarter ended for that quarter's
  const current: TargetEntry[] = rows
    .filter((r) => r.state === 'active' && text(r.period_to) >= period.from)
    .map((r) => ({ target: targetOf(r), standing: standingOf(targetOf(r), statsOf(r, ''), today) }));
  const previous = rows.filter((r) => text(r.period_to) >= period.previousFrom && text(r.period_from) <= period.previousTo);
  const average = meanAchievement(current.map((c) => c.standing));
  const before = meanAchievement(previous.map((r) => standingOf(targetOf(r), statsOf(r, 'prev_'), period.previousTo)));
  return {
    current,
    total: current.length,
    averageAchievement: average,
    previousTotal: previous.length,
    achievementChange: figureChange(average, before),
  };
}

const SERIES_STATUS_ORDER = { off_track: 0, at_risk: 1, on_track: 2 } as const;

/** The mean goal progress of the team at the end of each of the chart's weeks (a day that is today is read from where the goals stand now). */
function weeklyProgress(goals: readonly GoalRecord[], rows: readonly WsRow[], weeks: readonly string[], today: string, now: ReadonlyMap<string, number>): (number | null)[] {
  // updates come newest first; each key result's go oldest first
  const updates = new Map<string, UpdateFacts[]>();
  for (const r of [...rows].reverse()) {
    const list = updates.get(text(r.key_result_id)) ?? [];
    list.push({ value: num(r.value), createdAt: text(r.created_at) });
    updates.set(text(r.key_result_id), list);
  }
  return weeks.map((d) => meanProgress(goals, updates, d === today ? null : (d as IsoDate), now));
}

/** Before any date a record can have: where the running quarter's open things begin to count (nothing carried into it is left out). */
const EARLIEST = '2000-01-01';

/** The window of an answer for quarter `key`, and the day the chart ends on. */
export function windowOf(key: string, today: string): { period: WsHomePeriod; window: TeamWindow } {
  const period = periodOf(key);
  const live = periodOf(quarterOf(today));
  const isLive = live.key === key;
  // a quarter that has not begun has no weeks: its chart is left empty (`buildTeam`), whatever dates the reads take
  const seriesTo = seriesAnchor(period, today) ?? today;
  return { period, window: { from: period.from, to: period.to, previousFrom: period.previousFrom, previousTo: period.previousTo, seriesTo, seriesFrom: seriesDates(period, today)[0] ?? seriesTo, liveFrom: live.from, liveTo: live.to, isLive, openFrom: isLive ? EARLIEST : period.from } };
}

/** One batch of reads, as the answers' builders take them. */
async function read(ctx: WsContext, scope: Scope, key: string) {
  const { period, window } = windowOf(key, ctx.today);
  const statements = teamStatements(ctx, scope, window);
  // the goals module's progress figures ride in the same batch: a goal is the figure the Goals page gives it, here too
  const batch = await wsRead(ctx, [...statements, ...progressStmts(ctx, key, shiftPeriod(key, -1)?.key ?? key)]);
  const at = (index: number): readonly WsRow[] => batch[index] ?? [];
  const facts = progressFacts((index) => batch[statements.length + index] ?? []);
  return { period, window, at, facts, periods: offeredQuarters(nullableText(at(AT.firstJoined)[0]?.first_on), ctx.today) };
}

type Read = Awaited<ReturnType<typeof read>>;

/** The team's statements for quarter `key`, for Home to send in its own batch (one query per request): its list of who to look at first is made of them. */
export function teamReads(ctx: WsContext, key: string): Stmt[] {
  return teamStatements(ctx, { kind: 'team' }, windowOf(key, ctx.today).window);
}

/**
 * The people of the team as the table, the drawer and Home's list have them, from the rows of `teamReads` (`at` reads an answer by its place in them).
 * `quarter` holds, for each person and added up over the people, the goals at risk or off track (by the status they have, or closed with) and the targets
 * behind pace of the quarter chosen: the figures of Home's team summary and of its list of who to look at first, which follow the quarter.
 */
export function teamMembers(
  ctx: WsContext,
  key: string,
  at: (index: number) => readonly WsRow[],
  facts: ProgressFacts,
): { members: WsTeamMember[]; quarter: { goalsAtRisk: number; targetsBehind: number }; each: ReadonlyMap<string, { goalsAtRisk: number; targetsBehind: number }> } {
  const rows = byPerson({ period: windowOf(key, ctx.today).period, at, facts }, ctx.today);
  const entries = at(AT.people).map((p) => memberOf(rows, p));
  return {
    members: entries.map((e) => e.member),
    quarter: { goalsAtRisk: entries.reduce((sum, e) => sum + e.quarter.goalsAtRisk, 0), targetsBehind: entries.reduce((sum, e) => sum + e.quarter.targetsBehind, 0) },
    each: new Map(entries.map((e) => [e.member.person.id, e.quarter])),
  };
}

/** The rows each person's figures are made of, by person. */
function byPerson(r: Pick<Read, 'at' | 'period' | 'facts'>, today: string) {
  const { at, period, facts } = r;
  const live = periodOf(quarterOf(today));
  const isLive = live.key === period.key;
  const goalsOf = (rows: readonly WsRow[]): Map<string, GoalRecord[]> => {
    const out = new Map<string, GoalRecord[]>();
    for (const g of withTargets(goalsFrom(rows), facts)) out.set(g.ownerId, [...(out.get(g.ownerId) ?? []), g]);
    return out;
  };
  const goals = goalsOf(at(AT.goals));
  const previousUpdates = new Map<string, UpdateFacts[]>();
  for (const u of at(AT.prevUpdates)) previousUpdates.set(text(u.key_result_id), [{ value: num(u.value), createdAt: text(u.created_at) }]);
  const targets = groupBy(at(AT.targets), 'subject_person_id');
  // today's: the attention counts read the running quarter's goals and targets, which are the quarter's own when it is the one chosen
  const liveGoals = isLive ? goals : goalsOf(at(AT.liveGoals));
  const liveTargets = isLive ? targets : groupBy(at(AT.liveTargets), 'subject_person_id');
  const reviewsWaiting = groupBy(at(AT.reviewsWaiting), 'person_id');
  const checkinsQuarter = groupBy(at(AT.checkinsQuarter), 'person_id');
  const held = groupBy(at(AT.held), 'person_id');
  const actions = groupBy(at(AT.actions), 'person_id');
  const feedback = groupBy(at(AT.feedback), 'person_id');
  const stale = groupBy(at(AT.stale), 'person_id');
  const reviews = groupBy(at(AT.reviews), 'person_id');
  const checkinsLast = groupBy(at(AT.checkinsLast), 'person_id');
  const checkinsDue = groupBy(at(AT.checkinsDue), 'person_id');
  const next = new Map<string, WsRow>();
  for (const m of at(AT.meetingsWithMe)) if (!next.has(text(m.person_id)) && m.state === 'scheduled') next.set(text(m.person_id), m);
  return { period, live, today, goals, liveGoals, liveTargets, reviewsWaiting, checkinsQuarter, previousUpdates, now: facts.now, targets, held, actions, feedback, stale, reviews, checkinsLast, checkinsDue, next, meetingsWithMe: at(AT.meetingsWithMe) };
}

type Rows = ReturnType<typeof byPerson>;

const first = (map: ReadonlyMap<string, readonly WsRow[]>, id: string): WsRow | undefined => map.get(id)?.[0];
const dateOfInstant = (v: unknown): string | null => (v === null || v === undefined ? null : istDate(text(v) as IsoInstant));

/**
 * What needs a look on one person: the counts every screen reads through `attentionKinds` (the contract's one rule), whether it is the team's table, the
 * drawer, the person's page or Home's list. These are today's, whatever quarter is chosen (the attention list is a to-do list): a goal at risk or off
 * track and a target behind pace are those of the running quarter, counted from the same figures the person's page shows when it is the one chosen.
 */
function attentionOf(rows: Rows, id: string, live: Live): WsTeamAttentionCounts {
  return {
    checkinsOverdue: num(first(rows.checkinsDue, id)?.overdue),
    goalsNotUpdated: num(first(rows.stale, id)?.stale),
    reviewsWaiting: num(first(rows.reviewsWaiting, id)?.waiting),
    actionsOverdue: num(first(rows.actions, id)?.all_overdue),
    goalsAtRisk: live.goals.openAtRisk + live.goals.openOffTrack,
    targetsBehind: live.targets.current.filter((entry) => entry.standing.pace === 'behind').length,
  };
}

/** A person's goals and targets of the running quarter. */
interface Live {
  readonly goals: ReturnType<typeof goalFigures>;
  readonly targets: ReturnType<typeof targetFigures>;
}

const liveOf = (rows: Rows, id: string): Live => ({
  goals: goalFigures(rows.liveGoals.get(id) ?? [], rows.previousUpdates, rows.now, rows.live),
  targets: targetFigures(rows.liveTargets.get(id) ?? [], rows.live, rows.today),
});

/** A member of the team as the table and the drawer show them, with the figures of the quarter chosen that Home's list of who to look at first reads. */
function memberOf(rows: Rows, p: WsRow): { member: WsTeamMember; quarter: { goalsAtRisk: number; targetsBehind: number } } {
  const id = text(p.id);
  const goals = goalFigures(rows.goals.get(id) ?? [], rows.previousUpdates, rows.now, rows.period);
  const targets = targetFigures(rows.targets.get(id) ?? [], rows.period, rows.today);
  const live = liveOf(rows, id);
  return {
    member: {
      person: toPerson(p),
      direct: num(p.direct) === 1,
      goals: goals.total,
      goalProgress: goals.averageProgress,
      targets: targets.total,
      targetAchievement: targets.averageAchievement,
      oneOnOnesHeld: num(first(rows.held, id)?.held),
      lastOneOnOneOn: nullableText(first(rows.held, id)?.last_on),
      nextOneOnOneOn: nullableText(rows.next.get(id)?.scheduled_on),
      lastCheckinOn: nullableText(first(rows.checkinsLast, id)?.last_on),
      feedbackReceived: num(first(rows.feedback, id)?.received),
      reviewStage: (nullableText(first(rows.reviews, id)?.stage) as WsInsightsReviewStage | null) ?? null,
      attention: attentionOf(rows, id, live),
    },
    quarter: { goalsAtRisk: goals.atRisk + goals.offTrack, targetsBehind: targets.current.filter((entry) => entry.standing.pace === 'behind').length },
  };
}

/** What needs the manager: one item for each kind of thing on each person, the people with most first, then by name, at most 12. */
function attentionList(members: readonly WsTeamMember[]): WsTeamAttentionItem[] {
  const needing = members.filter((m) => needsAttention(m.attention));
  const ordered = [...needing].sort((a, b) => moreAttention(a.attention, b.attention) || a.person.displayName.localeCompare(b.person.displayName));
  return ordered
    .flatMap((m) => attentionKinds(m.attention).map(({ kind, count }) => ({ kind, person: { id: m.person.id, displayName: m.person.displayName }, count })))
    .slice(0, WS_TEAM_ATTENTION_MAX);
}

/** API-360: the team's dashboard for quarter `key` (a valid one that is not after today; the endpoint has checked). */
export async function buildTeam(ctx: WsContext, key: string): Promise<WsTeam> {
  const r = await read(ctx, { kind: 'team' }, key);
  const { period, at } = r;
  const rows = byPerson(r, ctx.today);
  const people = at(AT.people).map((p) => memberOf(rows, p).member);

  // the team's figures pool the goals and targets of everyone, as Home's team block does: the mean of all of them, not of the people's means
  const allGoals = [...rows.goals.values()].flat();
  const goals = goalFigures(allGoals, rows.previousUpdates, rows.now, period);
  const targets = targetFigures(at(AT.targets), period, ctx.today);
  const heldTeam = at(AT.heldTeam)[0];
  const reviewRows = at(AT.reviews);

  return {
    today: ctx.today,
    period,
    periods: r.periods,
    people,
    goals: {
      total: goals.total,
      onTrack: goals.onTrack,
      atRisk: goals.atRisk,
      offTrack: goals.offTrack,
      closed: goals.closed,
      averageProgress: goals.averageProgress,
      previousTotal: goals.previousTotal,
      progressChange: goals.progressChange,
    },
    targets: { total: targets.total, averageAchievement: targets.averageAchievement, previousTotal: targets.previousTotal, achievementChange: targets.achievementChange },
    oneOnOnes: { held: num(heldTeam?.held), previousHeld: num(heldTeam?.previous_held) },
    reviews: reviewRows.length === 0 ? null : { cycleName: text(reviewRows[0]?.cycle_name), total: reviewRows.length, done: reviewRows.filter((x) => num(x.manager_done) === 1).length },
    feedbackGiven: at(AT.feedback).reduce((sum, x) => sum + num(x.given), 0),
    // a quarter that has not begun has no weeks to draw (`seriesDates` gives none)
    series: { weeks: seriesDates(period, ctx.today), values: weeklyProgress(withTargets(goalsFrom(at(AT.seriesGoals)), r.facts).filter((g) => inWindow(g, period.from, period.to)), at(AT.seriesUpdates), seriesDates(period, ctx.today), ctx.today, r.facts.now) },
    attention: attentionList(people),
  };
}

/**
 * API-361: one person's page for quarter `key`. `null` is "no such person for you": the person is not in the caller's reach and the
 * caller is no admin, or there is no such person; the endpoint answers both the same.
 */
export async function buildTeamPerson(ctx: WsContext, personId: string, key: string): Promise<WsTeamPerson | null> {
  const r = await read(ctx, { kind: 'person', id: personId }, key);
  const { period, at } = r;
  const row = at(AT.people)[0];
  if (row === undefined) return null;
  const rows = byPerson(r, ctx.today);
  const id = text(row.id);
  const goals = goalFigures(rows.goals.get(id) ?? [], rows.previousUpdates, rows.now, period);
  const targets = targetFigures(rows.targets.get(id) ?? [], period, ctx.today);
  const live = liveOf(rows, id);
  const held = first(rows.held, id);
  const feedback = first(rows.feedback, id);
  const checkins = first(rows.checkinsQuarter, id);
  const review = first(rows.reviews, id);
  // the caller's own meetings with the person that fall in the quarter: the next ones scheduled (soonest first), then the latest held
  const mine = rows.meetingsWithMe.filter((m) => text(m.person_id) === id);
  const upcoming = mine.filter((m) => m.state === 'scheduled' && text(m.scheduled_on) >= ctx.today).sort((a, b) => text(a.scheduled_on).localeCompare(text(b.scheduled_on)));
  const recent = mine.filter((m) => m.state === 'completed');
  const meetings = [...upcoming.slice(0, WS_TEAM_MEETINGS_MAX / 2), ...recent.slice(0, WS_TEAM_MEETINGS_MAX / 2)].map((m) => ({
    id: text(m.id),
    scheduledOn: text(m.scheduled_on),
    startTime: nullableText(m.start_time),
    state: m.state === 'completed' ? ('completed' as const) : ('scheduled' as const),
  }));

  return {
    today: ctx.today,
    period,
    periods: r.periods,
    person: toPerson(row),
    joinedOn: nullableText(row.joined_on),
    direct: num(row.direct) === 1,
    goals: {
      total: goals.total,
      onTrack: goals.onTrack,
      atRisk: goals.atRisk,
      offTrack: goals.offTrack,
      closed: goals.closed,
      averageProgress: goals.averageProgress,
      previousTotal: goals.previousTotal,
      progressChange: goals.progressChange,
      items: [...goals.current]
        .sort((a, b) => Number(a.closed) - Number(b.closed) || SERIES_STATUS_ORDER[a.status] - SERIES_STATUS_ORDER[b.status] || b.weight - a.weight || a.title.localeCompare(b.title))
        .slice(0, WS_TEAM_GOALS_MAX)
        .map((g) => ({ id: g.id, title: g.title, progress: Math.round(goalProgress(g, NO_UPDATES, null, rows.now) ?? 0), status: g.status, closed: g.closed })),
    },
    targets: {
      total: targets.total,
      averageAchievement: targets.averageAchievement,
      previousTotal: targets.previousTotal,
      achievementChange: targets.achievementChange,
      items: [...targets.current]
        .sort((a, b) => Number(b.standing.pace === 'behind') - Number(a.standing.pace === 'behind') || a.standing.achievement - b.standing.achievement || a.target.metricName.localeCompare(b.target.metricName))
        .slice(0, WS_TEAM_TARGETS_MAX)
        .map((t) => ({ id: t.target.id, metricName: t.target.metricName, periodLabel: t.target.periodLabel, achievement: t.standing.achievement, elapsedPercent: elapsedOf(t.target, ctx.today), pace: t.standing.pace })),
    },
    oneOnOnes: {
      held: num(held?.held),
      previousHeld: num(held?.previous_held),
      lastOn: nullableText(held?.last_on),
      openActions: num(first(rows.actions, id)?.open_n),
      overdueActions: num(first(rows.actions, id)?.overdue),
      meetings,
    },
    checkins: { lastOn: nullableText(first(rows.checkinsLast, id)?.last_on), nextDueOn: dateOfInstant(checkins?.next_due), overdue: num(checkins?.overdue) },
    review: review === undefined ? null : { cycleName: text(review.cycle_name), stage: text(review.stage) as WsInsightsReviewStage },
    grades: at(AT.grades).flatMap((g) => {
      const grade = gradeRef(scaleOf(text(g.grade_scale_json)), nullableText(g.final_grade));
      return grade === null ? [] : [{ cycleName: text(g.cycle_name), grade }];
    }),
    feedback: { requested: num(feedback?.requested), received: num(feedback?.received), previousReceived: num(feedback?.previous_received), given: num(feedback?.given) },
    attention: attentionOf(rows, id, live),
  };
}
