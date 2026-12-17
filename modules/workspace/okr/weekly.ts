// The goals chart's arithmetic, with no I/O: the weeks of a quarter, and the mean progress of a set of goals at the end of
// each, read from the key results' update history (a key result's value on a date is its latest update by then, else where
// it started) and of the targets attached to them (a target's achievement from its entries dated by then). Pure functions over
// business dates (`YYYY-MM-DD`) and instants, so the rules are tested without a database.
import { meanOfPercents, quarterWeeks } from '@pms/contracts/api';
import { type IsoDate, istEndUtc } from '@pms/platform/time';
import { achievementOf, actualOf, type DatedEntry, statsUpTo } from '../targets/measure.ts';
import { keyResultPart, ownProgress, type ProgressPart, targetPart } from './progress.ts';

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

/** A target attached to a goal, as the chart reads it: its definition and when it was made. */
export interface WeeklyTarget {
  readonly id: string;
  readonly objectiveId: string;
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest' | 'average';
  readonly targetValue: number;
  readonly createdAt: string;
}

/** The attached active targets of the goals and their entries (oldest date first, by target id). */
export interface WeeklyTargets {
  readonly list: readonly WeeklyTarget[];
  readonly entries: ReadonlyMap<string, readonly DatedEntry[]>;
}

const NO_TARGETS: WeeklyTargets = { list: [], entries: new Map() };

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
export const weeksOf = (period: { readonly from: string; readonly to: string }, today: string): string[] => quarterWeeks(period, today);

/**
 * The mean progress, a whole percent, of the goals that pass `include` at the end of each week; null for a week in which none of
 * them existed or had a key result or a target yet. `updates` holds each key result's updates, oldest first. A goal is read by the
 * one formula of `ownProgress` (key results and targets alike); a goal measured by neither is left out of the weeks before the last,
 * which `settleLastWeek` takes from the rolled-up figures.
 */
export function weeklyProgress(
  goals: readonly WeeklyGoal[],
  keyResults: readonly WeeklyKeyResult[],
  updates: ReadonlyMap<string, readonly WeeklyUpdate[]>,
  weeks: readonly string[],
  include: (goal: WeeklyGoal) => boolean = () => true,
  targets: WeeklyTargets = NO_TARGETS,
): (number | null)[] {
  const chosen = goals.filter(include);
  const byGoal = new Map<string, WeeklyKeyResult[]>();
  for (const kr of keyResults) byGoal.set(kr.objectiveId, [...(byGoal.get(kr.objectiveId) ?? []), kr]);
  const targetsByGoal = new Map<string, WeeklyTarget[]>();
  for (const target of targets.list) targetsByGoal.set(target.objectiveId, [...(targetsByGoal.get(target.objectiveId) ?? []), target]);
  return weeks.map((week) => {
    const end = istEndUtc(week as IsoDate);
    const values: number[] = [];
    for (const goal of chosen) {
      if (goal.createdAt > end) continue;
      const parts: ProgressPart[] = [];
      for (const kr of byGoal.get(goal.id) ?? []) {
        if (kr.createdAt > end) continue;
        let value = kr.start;
        for (const update of updates.get(kr.id) ?? []) {
          if (update.createdAt > end) break;
          value = update.value;
        }
        parts.push(keyResultPart({ metric: kr.metric, start: kr.start, target: kr.target, current: value, weight: kr.weight }));
      }
      for (const target of targetsByGoal.get(goal.id) ?? []) {
        if (target.createdAt > end) continue;
        // an entry has a business date: the week's own date is its last day
        const actual = actualOf(target.aggregation, statsUpTo(targets.entries.get(target.id) ?? [], week));
        parts.push(targetPart(achievementOf(target.direction, target.targetValue, actual)));
      }
      const own = ownProgress(parts);
      if (own !== null) values.push(Math.round(own));
    }
    return meanOfPercents(values);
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
  const mean = (picked: readonly { readonly progress: number }[]): number | null => meanOfPercents(picked.map((g) => g.progress));
  series.all[last] = mean(goals);
  series.onTrack[last] = mean(goals.filter((g) => g.status === 'on_track'));
  series.atRisk[last] = mean(goals.filter((g) => g.status === 'at_risk'));
  series.offTrack[last] = mean(goals.filter((g) => g.status === 'off_track'));
}
