// The colour of a KPI tile's big value (ui-standards §4, "Status numbers carry their status colour"). One place decides it, so
// no screen picks a colour: a count takes its state's family, an average is judged against the share of the period gone, and a
// count of 0, a neutral count or a value before its period starts stays in the neutral ink.
import { WS_PACE_MARGIN, WS_PACE_RED_MARGIN } from '@pms/contracts/api';
import type { KpiTone } from '@pms/ui';

/** What a count counts, in the words of the state it stands for. */
export type CountState = 'on_track' | 'on_pace' | 'ahead' | 'at_risk' | 'behind' | 'entry_due' | 'waiting' | 'off_track' | 'overdue' | 'neutral';

const COUNT_TONE = {
  on_track: 'positive',
  on_pace: 'positive',
  ahead: 'positive',
  at_risk: 'warning',
  behind: 'warning',
  entry_due: 'warning',
  waiting: 'waiting',
  off_track: 'danger',
  overdue: 'danger',
  neutral: undefined,
} as const satisfies Record<CountState, KpiTone | undefined>;

/** A count's tone; a count of 0 has none. */
export function countTone(state: CountState, count: number | null | undefined): KpiTone | undefined {
  return count === null || count === undefined || count <= 0 ? undefined : COUNT_TONE[state];
}

/**
 * A list item's glyph is muted ink; only an item that is due takes amber, and one that is overdue red (ui-standards 4, Icon roles: List item).
 * A state that is neither (waiting, at risk, behind, off track) is not urgent in that sense and leaves the glyph muted, so no list row is
 * tinted by its family.
 */
export function glyphTone(state: CountState, count: number | null | undefined): KpiTone | undefined {
  return state === 'entry_due' || state === 'overdue' ? countTone(state, count) : undefined;
}

/** The share of a period gone, 0 to 100, on a day; null before it starts. Dates are `YYYY-MM-DD`, compared as days. */
export function elapsedPercent(from: string, to: string, today: string): number | null {
  const day = (iso: string): number => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;
  if (today < from) return null;
  const length = day(to) - day(from) + 1;
  return length <= 0 ? 100 : Math.min(100, Math.max(0, Math.round(((day(today) - day(from) + 1) * 100) / length)));
}

/** An average's tone against the share of the period gone: green within the margin of it or ahead, amber up to 25 points behind, red beyond. */
export function averageTone(value: number | null | undefined, elapsed: number | null | undefined): KpiTone | undefined {
  if (value === null || value === undefined || elapsed === null || elapsed === undefined || value <= 0) return undefined;
  const behind = elapsed - value;
  return behind <= WS_PACE_MARGIN ? 'positive' : behind <= WS_PACE_RED_MARGIN ? 'warning' : 'danger';
}
