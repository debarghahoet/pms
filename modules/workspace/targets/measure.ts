// How a target stands: the entries' aggregate, the achievement against the target, the share of the period gone, the
// pace, and whether an entry is due. Pure functions over numbers (integers in thousandths) and business dates, so the
// rules are checked in one place (targets.test.ts) and every list and detail answers the same way.
//
// ACHIEVEMENT is the actual against the target as a whole percent; when lower is better it is inverted, the target
// against the actual. It stops at 999 (WS_TARGET_ACHIEVEMENT_CAP).
//
// PACE compares progress with the share of the period gone, within a margin of 10 points either side:
// - an accumulating target (higher is better, entries summed): the achievement against the share gone;
// - a ceiling (lower is better, entries summed, such as a spend limit): the share of the target used so far against the
//   share gone, so using less than the time allows is ahead;
// - a level (entries averaged, or the latest one, either direction): the achievement against 100, because a level has
//   to meet the target from day one, not by the end.
// With no entry yet, a person is on pace only in the first tenth of the period. Before the period starts there is no pace.
import { WS_TARGET_ACHIEVEMENT_CAP, type WsTarget, type WsTargetPace } from '@pms/contracts/api';
import { daysBetween, type IsoDate } from '@pms/platform/time';

/** How far, in percentage points, progress may be from the share of the period gone and still be on pace. */
export const PACE_MARGIN = 10;
/** A cadence's gap: an entry is due once its last one is this many days old. */
export const ENTRY_GAP_DAYS = { daily: 1, weekly: 7, monthly: 30 } as const;

type Definition = Pick<WsTarget, 'direction' | 'aggregation' | 'cadence' | 'periodFrom' | 'periodTo' | 'targetValue' | 'state'>;

/** What a target's entries add up to. */
export interface EntryStats {
  readonly count: number;
  /** The sum of every entry's value. */
  readonly total: number;
  /** The value of the entry with the latest date. */
  readonly latest: number | null;
  /** The latest entry's date. */
  readonly lastOn: string | null;
}

export const NO_ENTRIES: EntryStats = { count: 0, total: 0, latest: null, lastOn: null };

/** One entry of a target: its business date and value. */
export interface DatedEntry {
  readonly on: string;
  readonly value: number;
}

/** The stats of the entries (oldest date first) dated on or before `date`: what a target stood at the end of that day. */
export function statsUpTo(entries: readonly DatedEntry[], date: string): EntryStats {
  let count = 0;
  let total = 0;
  let latest: number | null = null;
  let lastOn: string | null = null;
  for (const entry of entries) {
    if (entry.on > date) break;
    count += 1;
    total += entry.value;
    latest = entry.value;
    lastOn = entry.on;
  }
  return count === 0 ? NO_ENTRIES : { count, total, latest, lastOn };
}

/** The aggregate of the entries, or null with none. An average rounds to the nearest thousandth. */
export function actualOf(aggregation: Definition['aggregation'], stats: EntryStats): number | null {
  if (stats.count === 0) return null;
  if (aggregation === 'sum') return stats.total;
  if (aggregation === 'latest') return stats.latest;
  return Math.round(stats.total / stats.count);
}

const capped = (percent: number): number => Math.max(0, Math.min(WS_TARGET_ACHIEVEMENT_CAP, Math.round(percent)));

/** The actual against the target as a whole percent, inverted when lower is better; 0 with no entries. */
export function achievementOf(direction: Definition['direction'], targetValue: number, actual: number | null): number {
  if (actual === null) return 0;
  if (direction === 'higher') return capped((actual * 100) / targetValue);
  return actual <= 0 ? WS_TARGET_ACHIEVEMENT_CAP : capped((targetValue * 100) / actual);
}

/** The share of the period gone by `today`, a whole percent: 0 before it starts, 100 from its last day. */
export function elapsedOf(periodFrom: string, periodTo: string, today: string): number {
  const total = daysBetween(periodFrom as IsoDate, periodTo as IsoDate) + 1;
  const passed = Math.min(total, Math.max(0, daysBetween(periodFrom as IsoDate, today as IsoDate) + 1));
  return Math.round((passed * 100) / total);
}

export function paceOf(definition: Definition, actual: number | null, achievement: number, elapsed: number, today: string): WsTargetPace | null {
  if (today < definition.periodFrom) return null;
  if (actual === null) return elapsed <= PACE_MARGIN ? 'on_pace' : 'behind';
  if (definition.aggregation !== 'sum') {
    return achievement >= 100 + PACE_MARGIN ? 'ahead' : achievement >= 100 - PACE_MARGIN ? 'on_pace' : 'behind';
  }
  if (definition.direction === 'higher') {
    return achievement >= elapsed + PACE_MARGIN ? 'ahead' : achievement >= elapsed - PACE_MARGIN ? 'on_pace' : 'behind';
  }
  const used = (actual * 100) / definition.targetValue;
  return used <= elapsed - PACE_MARGIN ? 'ahead' : used <= elapsed + PACE_MARGIN ? 'on_pace' : 'behind';
}

/** An active target inside its period whose last entry (or, with none, the period's start) is as old as its cadence's gap. */
export function entryDueOf(definition: Definition, lastOn: string | null, today: string): boolean {
  if (definition.state !== 'active' || today < definition.periodFrom || today > definition.periodTo) return false;
  const since = daysBetween((lastOn ?? definition.periodFrom) as IsoDate, today as IsoDate);
  return since >= ENTRY_GAP_DAYS[definition.cadence];
}
