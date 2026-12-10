// How a target stands, for the insights figures: the achievement against the target and whether it is behind pace.
// These are the same rules the targets screens use (a whole percent, inverted when lower is better and stopped at 999;
// pace within 10 points of the share of the period gone, a level held to 100 from the first day), written here again
// because a module reads the tables and never another module's code. Pure functions, over integers in thousandths and
// business dates.
import { WS_PACE_MARGIN, WS_TARGET_ACHIEVEMENT_CAP } from '@pms/contracts/api';
import { daysBetween, type IsoDate } from '@pms/platform/time';

/** How far, in percentage points, progress may be from the share of the period gone and still be on pace. */
export const PACE_MARGIN = WS_PACE_MARGIN;

export interface TargetFacts {
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest' | 'average';
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly targetValue: number;
  /** How many entries, the sum of their values, and the value of the latest one. */
  readonly entries: number;
  readonly total: number;
  readonly latest: number | null;
}

const capped = (percent: number): number => (Number.isFinite(percent) ? Math.max(0, Math.min(WS_TARGET_ACHIEVEMENT_CAP, Math.round(percent))) : 0);

/** What the entries add up to, or null with none. */
function actualOf(t: TargetFacts): number | null {
  if (t.entries === 0) return null;
  if (t.aggregation === 'sum') return t.total;
  if (t.aggregation === 'latest') return t.latest;
  return Math.round(t.total / t.entries);
}

/** The share of the period gone by `today`, a whole percent. */
export function elapsedOf(t: TargetFacts, today: string): number {
  const total = daysBetween(t.periodFrom as IsoDate, t.periodTo as IsoDate) + 1;
  const passed = Math.min(total, Math.max(0, daysBetween(t.periodFrom as IsoDate, today as IsoDate) + 1));
  return Math.round((passed * 100) / total);
}

/** The actual against the target as a whole percent, inverted when lower is better; 0 with no entries. */
export function achievementOf(t: TargetFacts): number {
  const actual = actualOf(t);
  if (actual === null) return 0;
  if (t.direction === 'higher') return capped((actual * 100) / t.targetValue);
  return actual <= 0 ? WS_TARGET_ACHIEVEMENT_CAP : capped((t.targetValue * 100) / actual);
}

/** Whether the target is behind pace today. A target whose period has not started is not behind. */
export function isBehind(t: TargetFacts, today: string): boolean {
  if (today < t.periodFrom) return false;
  const actual = actualOf(t);
  const elapsed = elapsedOf(t, today);
  if (actual === null) return elapsed > PACE_MARGIN;
  const achievement = achievementOf(t);
  if (t.aggregation !== 'sum') return achievement < 100 - PACE_MARGIN;
  if (t.direction === 'higher') return achievement < elapsed - PACE_MARGIN;
  return (actual * 100) / t.targetValue > elapsed + PACE_MARGIN;
}
