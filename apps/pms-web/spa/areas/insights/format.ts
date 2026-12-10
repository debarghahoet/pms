// How Insights writes a figure: counts in the Indian number format, and a dash where there is no value. Pure.
import { formatCount } from '../../format.ts';
import { INSIGHTS } from './copy.ts';

export const count = formatCount;

/** A count, or a dash when there is none; `suffix` follows it ("%"). */
export const countOrDash = (value: number | null, suffix = ''): string => (value === null ? INSIGHTS.figures.dash : `${count(value)}${suffix}`);

/** A share as a whole-number percentage, or a dash. */
export const percentOrDash = (value: number | null): string => (value === null ? INSIGHTS.figures.dash : INSIGHTS.figures.percent(value));

/**
 * A share as it reads over its total: "40%", or "0 of 21" when none of some are (never "0%"); a dash when there is no share.
 * `total` is what the share is over (a person's goals).
 */
export const shareOrOutOf = (value: number | null, total: number): string => (value === null ? INSIGHTS.figures.dash : value === 0 && total > 0 ? INSIGHTS.figures.outOf(0, total) : INSIGHTS.figures.percent(value));

const COMPACT = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

/** A count for a place with little room (a table cell, a chart's axis): in full up to 99,999, then short ("12L"). */
export const compactCount = (value: number): string => (value < 100_000 ? count(value) : COMPACT.format(value));
