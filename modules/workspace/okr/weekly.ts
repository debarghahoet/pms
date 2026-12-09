// The goals chart's arithmetic, with no I/O: the weeks of a quarter, and the mean progress of a set of goals at the end of
// each, read from the key results' update history (a key result's value on a date is its latest update by then, else where
// it started). Pure functions over business dates (`YYYY-MM-DD`) and instants, so the rules are tested without a database.
import { WS_OKR_WEEKLY_MAX } from '@pms/contracts/api';
import { addDays, type IsoDate, istEndUtc } from '@pms/platform/time';
import { keyResultProgress } from './progress.ts';

export interface WeeklyKeyResult {
  readonly id: string;
  readonly objectiveId: string;
  readonly metric: string;
  readonly start: number;
  readonly target: number;
  /** Thousandths: 1000 is a weight of 1. */
  readonly weight: number;
  readonly createdAt: string;
}

export interface WeeklyGoal {
  readonly id: string;
  readonly status: 'on_track' | 'at_risk' | 'off_track';
  readonly createdAt: string;
}

export interface WeeklyUpdate {
  readonly value: number;
  readonly createdAt: string;
}

/** The week-end dates of a quarter, oldest first: the quarter's last day or today, and each week before it, back to its first day. */
export function weeksOf(period: { readonly from: string; readonly to: string }, today: string): string[] {
  const last = period.from > today ? null : today < period.to ? today : period.to;
  if (last === null) return [];
  const weeks: string[] = [];
  for (let d = last; d >= period.from && weeks.length < WS_OKR_WEEKLY_MAX; d = addDays(d as IsoDate, -7)) weeks.unshift(d);
  return weeks;
}

/**
 * The mean progress, a whole percent, of the goals that pass `include` at the end of each week; null for a week in which none of
 * them existed or had a key result yet. `updates` holds each key result's updates, oldest first.
 */
export function weeklyProgress(
  goals: readonly WeeklyGoal[],
  keyResults: readonly WeeklyKeyResult[],
  updates: ReadonlyMap<string, readonly WeeklyUpdate[]>,
  weeks: readonly string[],
  include: (goal: WeeklyGoal) => boolean = () => true,
): (number | null)[] {
  const chosen = goals.filter(include);
  const byGoal = new Map<string, WeeklyKeyResult[]>();
  for (const kr of keyResults) byGoal.set(kr.objectiveId, [...(byGoal.get(kr.objectiveId) ?? []), kr]);
  return weeks.map((week) => {
    const end = istEndUtc(week as IsoDate);
    const values: number[] = [];
    for (const goal of chosen) {
      if (goal.createdAt > end) continue;
      let sum = 0;
      let weights = 0;
      for (const kr of byGoal.get(goal.id) ?? []) {
        if (kr.createdAt > end) continue;
        let value = kr.start;
        for (const update of updates.get(kr.id) ?? []) {
          if (update.createdAt > end) break;
          value = update.value;
        }
        sum += keyResultProgress({ metric: kr.metric, start: kr.start, target: kr.target, current: value }) * kr.weight;
        weights += kr.weight;
      }
      if (weights > 0) values.push(sum / weights);
    }
    return values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  });
}

/** How many goals were waiting for a decision at the end of each week: submitted by then, and not yet decided. */
export function waitingByWeek(goals: readonly { readonly submittedAt: string; readonly decidedAt: string | null }[], weeks: readonly string[]): number[] {
  return weeks.map((week) => {
    const end = istEndUtc(week as IsoDate);
    return goals.filter((g) => g.submittedAt <= end && (g.decidedAt === null || g.decidedAt > end)).length;
  });
}

/**
 * The chart's last point is today, and today is what the figures above the chart say: the mean progress of the listed goals as they stand,
 * rolled up (a department's or company's goal takes its progress from the goals aligned to it, and has no key results of its own for the
 * weekly arithmetic to read). So the last week of each series is the listed goals' own mean, as the figures are, and the weeks before it
 * stay what the key results' history says. Nothing changes where the quarter is over (its last week is its last day, not today).
 */
export function settleLastWeek(
  series: { readonly all: (number | null)[]; readonly onTrack: (number | null)[]; readonly atRisk: (number | null)[]; readonly offTrack: (number | null)[] },
  weeks: readonly string[],
  today: string,
  goals: readonly { readonly status: string; readonly progress: number }[],
): void {
  const last = weeks.length - 1;
  if (last < 0 || weeks[last] !== today) return;
  const mean = (picked: readonly { readonly progress: number }[]): number | null => (picked.length === 0 ? null : Math.round(picked.reduce((sum, g) => sum + g.progress, 0) / picked.length));
  series.all[last] = mean(goals);
  series.onTrack[last] = mean(goals.filter((g) => g.status === 'on_track'));
  series.atRisk[last] = mean(goals.filter((g) => g.status === 'at_risk'));
  series.offTrack[last] = mean(goals.filter((g) => g.status === 'off_track'));
}
