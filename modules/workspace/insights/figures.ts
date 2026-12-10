// From the rows to the answer: each person's figures, then the totals, which are sums over the same rows so a figure
// and the people behind it always agree. Pure code, no I/O.
import { WS_INSIGHTS_WEEKS, type WsInsightsOverview, type WsInsightsPerson, type WsInsightsReviewStage } from '@pms/contracts/api';
import { toPerson, type WsRow } from '../core/index.ts';
import { achievementOf, elapsedOf, isBehind } from './measure.ts';
import type { RawFigures, Reach } from './reads.ts';

const num = (row: WsRow | undefined, key: string): number => Number(row?.[key] ?? 0);
const text = (row: WsRow | undefined, key: string): string | null => (row?.[key] === null || row?.[key] === undefined ? null : String(row[key]));
/** A whole percent, or null when there is nothing to divide. */
const percent = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part * 100) / whole));
const sum = <T>(items: readonly T[], pick: (item: T) => number): number => items.reduce((total, item) => total + pick(item), 0);

function byPerson(rows: readonly WsRow[]): Map<string, WsRow> {
  return new Map(rows.map((row) => [String(row.person_id), row]));
}

/** The counts of a `week` column as a trend of `WS_INSIGHTS_WEEKS` values, the newest last. */
function weekly(rows: readonly WsRow[]): number[] {
  const out = Array.from({ length: WS_INSIGHTS_WEEKS }, () => 0);
  for (const row of rows) {
    const index = WS_INSIGHTS_WEEKS - 1 - num(row, 'week');
    if (index >= 0 && index < WS_INSIGHTS_WEEKS) out[index] = num(row, 'n');
  }
  return out;
}

/** A person's targets worked out: how many, how many behind pace and the mean achievement. */
function targetFigures(raw: RawFigures, today: string): Map<string, { count: number; behind: number; achievements: number[]; elapsed: number[] }> {
  const out = new Map<string, { count: number; behind: number; achievements: number[]; elapsed: number[] }>();
  for (const row of raw.targets) {
    const facts = {
      direction: row.direction === 'lower' ? ('lower' as const) : ('higher' as const),
      aggregation: row.aggregation === 'latest' ? ('latest' as const) : row.aggregation === 'average' ? ('average' as const) : ('sum' as const),
      periodFrom: String(row.period_from),
      periodTo: String(row.period_to),
      targetValue: num(row, 'target_value'),
      entries: num(row, 'entries'),
      total: num(row, 'total'),
      latest: row.latest === null || row.latest === undefined ? null : Number(row.latest),
    };
    const id = String(row.person_id);
    const mine = out.get(id) ?? { count: 0, behind: 0, achievements: [], elapsed: [] };
    mine.count += 1;
    mine.behind += isBehind(facts, today) ? 1 : 0;
    // as the Targets page averages them: each target counted up to 100
    mine.achievements.push(Math.min(100, achievementOf(facts)));
    mine.elapsed.push(elapsedOf(facts, today));
    out.set(id, mine);
  }
  return out;
}

const mean = (values: readonly number[]): number | null => (values.length === 0 ? null : Math.round(sum(values, (v) => v) / values.length));

/** The whole answer: the rows of every person in scope and the totals over them. */
export function buildOverview(raw: RawFigures, reach: Reach, department: string | null, today: string): WsInsightsOverview {
  const goals = byPerson(raw.goals);
  const meetings = byPerson(raw.meetings);
  const feedback = byPerson(raw.feedback);
  const given = byPerson(raw.feedbackGiven);
  const reviews = byPerson(raw.reviews);
  const targets = targetFigures(raw, today);

  const items: WsInsightsPerson[] = raw.people.map((row) => {
    const id = String(row.id);
    const g = goals.get(id);
    const t = targets.get(id);
    const m = meetings.get(id);
    const f = feedback.get(id);
    const active = num(g, 'active');
    const aligned = num(g, 'aligned');
    const stage = text(reviews.get(id), 'stage');
    return {
      person: toPerson(row),
      goals: active,
      goalsOnTrack: num(g, 'on_track'),
      goalsAtRisk: num(g, 'at_risk'),
      goalsOffTrack: num(g, 'off_track'),
      goalsStale: num(g, 'stale'),
      goalsAligned: aligned,
      goalsAwaitingApproval: num(g, 'awaiting'),
      alignedPercent: percent(aligned, active),
      targets: t?.count ?? 0,
      targetsBehind: t?.behind ?? 0,
      targetAchievement: mean(t?.achievements ?? []),
      oneOnOnesHeld: num(m, 'held'),
      lastOneOnOneOn: text(m, 'last_on'),
      feedbackPending: num(f, 'pending'),
      feedbackResponded: num(f, 'responded'),
      feedbackReceived: num(f, 'received'),
      feedbackGiven: num(given.get(id), 'given'),
      reviewStage: stage === null ? null : (stage as WsInsightsReviewStage),
    };
  });

  const stageCount = (stage: WsInsightsReviewStage): number => items.filter((item) => item.reviewStage === stage).length;
  const reviewed = items.filter((item) => item.reviewStage !== null).length;
  const managerDone = stageCount('in_calibration') + stageCount('published') + stageCount('acknowledged');
  const allAchievements = [...targets.values()].flatMap((t) => t.achievements);
  const allElapsed = [...targets.values()].flatMap((t) => t.elapsed);
  const asked = sum(raw.feedback, (row) => num(row, 'asked'));
  const responded = sum(raw.feedback, (row) => num(row, 'responded'));
  const activeGoals = sum(items, (item) => item.goals);
  const alignedGoals = sum(items, (item) => item.goalsAligned);

  return {
    people: raw.total,
    truncated: raw.total > items.length,
    departments: [...reach.departments],
    departmentId: department,
    goals: {
      active: activeGoals,
      onTrack: sum(items, (item) => item.goalsOnTrack),
      atRisk: sum(items, (item) => item.goalsAtRisk),
      offTrack: sum(items, (item) => item.goalsOffTrack),
      stale: sum(items, (item) => item.goalsStale),
      aligned: alignedGoals,
      awaitingApproval: sum(items, (item) => item.goalsAwaitingApproval),
      alignedPercent: percent(alignedGoals, activeGoals),
      weekly: weekly(raw.updatesWeekly),
    },
    targets: {
      count: sum(items, (item) => item.targets),
      behind: sum(items, (item) => item.targetsBehind),
      averageAchievement: mean(allAchievements),
      /** The mean share of their periods gone, which the average is judged against. */
      averageElapsed: mean(allElapsed),
    },
    oneOnOnes: {
      held: num(raw.meetingsTeam, 'held'),
      previousHeld: num(raw.meetingsTeam, 'previous'),
      peopleWithNone: items.filter((item) => item.oneOnOnesHeld === 0).length,
      weekly: weekly(raw.meetingsWeekly),
    },
    feedback: { asked, responded, responseRate: percent(responded, asked) },
    reviews: {
      cycle: raw.cycle === undefined ? null : { id: String(raw.cycle.id), name: String(raw.cycle.name), state: String(raw.cycle.state) },
      total: reviewed,
      awaitingSelf: stageCount('awaiting_self'),
      awaitingManager: stageCount('awaiting_manager'),
      inCalibration: stageCount('in_calibration'),
      published: stageCount('published'),
      acknowledged: stageCount('acknowledged'),
      managerDonePercent: percent(managerDone, reviewed),
    },
    items,
  };
}
