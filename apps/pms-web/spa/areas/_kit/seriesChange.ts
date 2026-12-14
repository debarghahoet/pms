// What a chart legend says of a series of levels (goal progress by week, target achievement by month): how far it has moved over the weeks or months shown,
// from its first point to its latest. The tile above the chart says where the figure stands now and its change against the last quarter, so the legend
// carries a third, different fact (ui-standards: a legend carries the totals, none repeated in the card). It is never the mean of the points: a level
// averaged over time is a number nobody asked for, and it read as a second, wrong "average progress" next to the tile.
//
// One function for every progress chart (Goals, Home, My team, Targets by month), so they say it one way and cannot drift apart.

import { signedPoints } from '../../shared/counts.ts';

export interface SeriesChange {
  /** Whole points from the first point to the latest; negative when it fell. */
  readonly change: number;
  /** The label of the first point (the date or month the change is counted from), as the chart's axis says it. */
  readonly since: string;
}

const isPoint = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);

/** The change from the first to the latest point, or null when the series has fewer than two points to compare (a single point has nothing to change from). */
export function seriesChange(values: readonly (number | null)[], labels: readonly string[]): SeriesChange | null {
  const first = values.findIndex(isPoint);
  let last = -1;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (isPoint(values[i])) {
      last = i;
      break;
    }
  }
  if (first < 0 || last <= first) return null;
  return { change: Math.round((values[last] as number) - (values[first] as number)), since: labels[first] ?? '' };
}

/** "+31 pts since 1 Oct", "-5 pts since 1 Oct", or "No change since 1 Oct". */
export function changeText({ change, since }: SeriesChange): string {
  if (change === 0) return `No change since ${since}`;
  return `${signedPoints(change)} since ${since}`;
}

/** The legend's total for a series: its change over the period in words, or nothing when it has too few points. The one thing every progress chart's legend carries. */
export function legendChange(values: readonly (number | null)[], labels: readonly string[]): { total?: string } {
  const change = seriesChange(values, labels);
  return change === null ? {} : { total: changeText(change) };
}
