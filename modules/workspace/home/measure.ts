// The dashboard's arithmetic, with no I/O: a key result's and a goal's progress now and at a past date, how a target
// stands (achievement and pace, by the same rules the targets screens use, written here again because a module reads the
// tables and never another module's code), and the weekly points of a trend. Integers in thousandths and business dates.
import { meanOfPercents, quarterWeeks, WS_PACE_MARGIN, WS_HOME_SERIES_MONTHS, WS_HOME_TREND_WEEKS, WS_TARGET_ACHIEVEMENT_CAP } from '@pms/contracts/api';
import { addDays, daysBetween, type IsoDate, istEndUtc } from '@pms/platform/time';
import { keyResultPart, keyResultProgress as okrKeyResultProgress, ownProgress, type ProgressPart, targetPart } from '../okr/progress.ts';

// ---- goals -------------------------------------------------------------------------------------------------------

export interface KeyResultFacts {
  readonly id: string;
  readonly metric: string;
  readonly start: number;
  readonly target: number;
  readonly current: number;
  /** Thousandths: 1000 is a weight of 1. */
  readonly weight: number;
  readonly createdAt: string;
}

/** An active target attached to a goal, with its entries (oldest date first): what the goal's progress reads it by. */
export interface GoalTargetFacts {
  readonly id: string;
  readonly createdAt: string;
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest' | 'average';
  readonly targetValue: number;
  readonly entries: readonly EntryFacts[];
}

export interface GoalFacts {
  readonly id: string;
  readonly title: string;
  readonly status: 'on_track' | 'at_risk' | 'off_track';
  readonly closed: boolean;
  readonly weight: number;
  readonly createdAt: string;
  readonly keyResults: readonly KeyResultFacts[];
  /** The active targets attached to it; none where the read did not ask for them. */
  readonly targets?: readonly GoalTargetFacts[];
}

/** One progress update of a key result. */
export interface UpdateFacts {
  readonly value: number;
  readonly createdAt: string;
}

/** A key result's progress, 0 to 100 (not rounded): where its value sits between its start and its target. */
export function keyResultProgress(metric: string, start: number, target: number, value: number): number {
  return okrKeyResultProgress({ metric, start, target, current: value });
}

/** The value of a key result on a date: its latest update by then, else where it started. Null before it existed. */
function valueAt(kr: KeyResultFacts, updates: readonly UpdateFacts[], end: string): number | null {
  if (kr.createdAt > end) return null;
  let value = kr.start;
  for (const update of updates) {
    if (update.createdAt > end) break;
    value = update.value;
  }
  return value;
}

/**
 * A goal's progress, 0 to 100 (not rounded): the weighted mean of its key results and its attached targets (`ownProgress`, the goals module's one
 * formula). `asOf` is the date to read it at (null: now). Now, `now` holds the figures of the goals the quarter's progress was worked out for
 * (`toUniverse`, which also rolls a goal that has neither up from the goals aligned to it), and a goal in it is read from there, so Home and My team give the figure the
 * Goals page gives; a goal not in it is read from its own key results' current values. A goal with neither is 0; one that did not exist yet is null.
 */
export function goalProgress(goal: GoalFacts, updates: ReadonlyMap<string, readonly UpdateFacts[]>, asOf: IsoDate | null, now?: ReadonlyMap<string, number>): number | null {
  const end = asOf === null ? null : istEndUtc(asOf);
  if (end !== null && goal.createdAt > end) return null;
  if (end === null) {
    const rolled = now?.get(goal.id);
    if (rolled !== undefined) return rolled;
  }
  const parts: ProgressPart[] = [];
  for (const kr of goal.keyResults) {
    const value = end === null ? kr.current : valueAt(kr, updates.get(kr.id) ?? [], end);
    if (value === null) continue;
    parts.push(keyResultPart({ metric: kr.metric, start: kr.start, target: kr.target, current: value, weight: kr.weight }));
  }
  for (const target of goal.targets ?? []) {
    if (end !== null && target.createdAt > end) continue;
    const stats = statsAsOf(target.entries, asOf ?? '9999-12-31');
    parts.push(targetPart(achievementOf(target, stats)));
  }
  return ownProgress(parts) ?? 0;
}

/**
 * The mean of the goals' progress at a date, as the Goals page has it: each goal's whole percentage (the figure its row shows), then their mean
 * (`meanOfPercents`, the one function every average of goals uses). Null when no goal existed then.
 */
export function meanProgress(goals: readonly GoalFacts[], updates: ReadonlyMap<string, readonly UpdateFacts[]>, asOf: IsoDate | null, now?: ReadonlyMap<string, number>): number | null {
  const values = goals.map((goal) => goalProgress(goal, updates, asOf, now)).filter((v): v is number => v !== null);
  return meanOfPercents(values.map((v) => Math.round(v)));
}

/** The dates of a trend, oldest first: today and each week before it. */
export function trendDates(today: IsoDate): IsoDate[] {
  return Array.from({ length: WS_HOME_TREND_WEEKS }, (_, i) => addDays(today, -7 * (WS_HOME_TREND_WEEKS - 1 - i)));
}

/**
 * The dates of the progress chart, oldest first: the week-ends of the quarter (`quarterWeeks`, the one list the Goals page draws its weeks on too), so the
 * same goals read the same points from the same start on both screens. None for a quarter that has not begun.
 */
export function seriesDates(period: { readonly from: string; readonly to: string }, today: string): IsoDate[] {
  return quarterWeeks(period, today) as IsoDate[];
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** The calendar months of the monthly counts, oldest first, ending with the month of `today` (`YYYY-MM`). */
export function monthKeys(today: string): string[] {
  const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return Array.from({ length: WS_HOME_SERIES_MONTHS }, (_, i) => {
    const at = index - (WS_HOME_SERIES_MONTHS - 1 - i);
    return `${Math.floor(at / 12)}-${pad2((at % 12) + 1)}`;
  });
}

/**
 * The day a quarter's charts end on: the quarter's last day once it is over, today while it runs, and none before it starts (a quarter that has
 * not begun has no weeks or months to draw). Every trend, weekly line and monthly count of a quarter reads up to this day, so none shows another
 * quarter's data beside the quarter chosen.
 */
export function seriesAnchor(period: { readonly from: string; readonly to: string }, today: string): string | null {
  if (period.from > today) return null;
  return period.to < today ? period.to : today;
}

/** The calendar months of a quarter that have begun, oldest first (`YYYY-MM`): none for a quarter that has not started. */
export function quarterMonths(period: { readonly from: string; readonly to: string }, today: string): string[] {
  const anchor = seriesAnchor(period, today);
  if (anchor === null) return [];
  const first = Number(period.from.slice(0, 4)) * 12 + Number(period.from.slice(5, 7)) - 1;
  const last = Number(anchor.slice(0, 4)) * 12 + Number(anchor.slice(5, 7)) - 1;
  return Array.from({ length: last - first + 1 }, (_, i) => `${Math.floor((first + i) / 12)}-${pad2(((first + i) % 12) + 1)}`);
}

/** The first day of a month (`YYYY-MM`). */
export const monthStart = (month: string): string => `${month}-01`;

/** The last day of a month, or `today` when the month is the current one: the date a month's figure is read at. */
export function monthReadAt(month: string, today: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = m === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  const end = `${month}-${pad2(last)}`;
  return end < today ? end : today;
}

/** A trend needs two points to be a line; with fewer it is empty. */
export const asTrend = (values: readonly (number | null)[]): number[] => {
  const real = values.filter((v): v is number => v !== null);
  return real.length >= 2 ? real : [];
};

// ---- targets -----------------------------------------------------------------------------------------------------

/** How far, in percentage points, progress may be from the share of the period gone and still be on pace. */
export const PACE_MARGIN = WS_PACE_MARGIN;

export interface TargetFacts {
  readonly id: string;
  readonly metricName: string;
  readonly periodLabel: string;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly targetValue: number;
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest' | 'average';
}

/** What a target's entries add up to by a date. */
export interface EntryStats {
  readonly count: number;
  readonly total: number;
  readonly latest: number | null;
}

export const NO_ENTRIES: EntryStats = { count: 0, total: 0, latest: null };

export interface EntryFacts {
  readonly on: string;
  readonly value: number;
}

/** The stats of the entries (sorted by date) dated on or before `asOf`. */
export function statsAsOf(entries: readonly EntryFacts[], asOf: string): EntryStats {
  let count = 0;
  let total = 0;
  let latest: number | null = null;
  for (const entry of entries) {
    if (entry.on > asOf) break;
    count += 1;
    total += entry.value;
    latest = entry.value;
  }
  return count === 0 ? NO_ENTRIES : { count, total, latest };
}

function actualOf(aggregation: TargetFacts['aggregation'], stats: EntryStats): number | null {
  if (stats.count === 0) return null;
  if (aggregation === 'sum') return stats.total;
  if (aggregation === 'latest') return stats.latest;
  return Math.round(stats.total / stats.count);
}

const capped = (percent: number): number => Math.max(0, Math.min(WS_TARGET_ACHIEVEMENT_CAP, Math.round(percent)));

/** The share of the period gone by `asOf`, a whole percent: 0 before it starts, 100 from its last day. */
export function elapsedOf(target: TargetFacts, asOf: string): number {
  const total = daysBetween(target.periodFrom as IsoDate, target.periodTo as IsoDate) + 1;
  const passed = Math.min(total, Math.max(0, daysBetween(target.periodFrom as IsoDate, asOf as IsoDate) + 1));
  return Math.round((passed * 100) / total);
}

/** The actual against the target as a whole percent, inverted when lower is better, up to 999; 0 with no entries. */
export function achievementOf(target: Pick<TargetFacts, 'direction' | 'aggregation' | 'targetValue'>, stats: EntryStats): number {
  const actual = actualOf(target.aggregation, stats);
  if (actual === null) return 0;
  if (target.direction === 'higher') return capped((actual * 100) / target.targetValue);
  return actual <= 0 ? WS_TARGET_ACHIEVEMENT_CAP : capped((target.targetValue * 100) / actual);
}

export interface TargetStanding {
  /** The actual against the target as a whole percent, inverted when lower is better; 0 with no entries. */
  readonly achievement: number;
  /** Null before the period starts. */
  readonly pace: 'ahead' | 'on_pace' | 'behind' | null;
}

/**
 * How a target stands on `asOf`. Achievement is the actual against the target (inverted when lower is better), up to 999.
 * Pace compares progress with the share of the period gone, within a margin of 10 points: an accumulating target by
 * its achievement, a ceiling by the share of it used, a level (averaged or latest) against 100 from the first day.
 * With no entry yet a target is on pace only in the first tenth of its period.
 */
export function standingOf(target: TargetFacts, stats: EntryStats, asOf: string): TargetStanding {
  const actual = actualOf(target.aggregation, stats);
  const achievement = achievementOf(target, stats);
  if (asOf < target.periodFrom) return { achievement, pace: null };
  const elapsed = elapsedOf(target, asOf);
  if (actual === null) return { achievement, pace: elapsed <= PACE_MARGIN ? 'on_pace' : 'behind' };
  if (target.aggregation !== 'sum') {
    return { achievement, pace: achievement >= 100 + PACE_MARGIN ? 'ahead' : achievement >= 100 - PACE_MARGIN ? 'on_pace' : 'behind' };
  }
  if (target.direction === 'higher') {
    return { achievement, pace: achievement >= elapsed + PACE_MARGIN ? 'ahead' : achievement >= elapsed - PACE_MARGIN ? 'on_pace' : 'behind' };
  }
  const used = (actual * 100) / target.targetValue;
  return { achievement, pace: used <= elapsed - PACE_MARGIN ? 'ahead' : used <= elapsed + PACE_MARGIN ? 'on_pace' : 'behind' };
}

/** The mean achievement of standings, each counted up to 100, rounded; null with none. */
export function meanAchievement(standings: readonly TargetStanding[]): number | null {
  if (standings.length === 0) return null;
  return Math.round(standings.reduce((sum, s) => sum + Math.min(100, s.achievement), 0) / standings.length);
}
