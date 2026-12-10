// The headline figure every area's summary strip is made of: the kit's KpiStripItem, with its comparison beside it and the
// whole figure a link to the records it counts (UX rules 7 and 11). A summary is a `KpiStrip` of these (3 to 5 in a row).
// Its geometry is the same loading or loaded: the label, the figure's line and the meter's room are held. Small, because the
// areas' skeletons import it.
import { type DeltaProps, KpiStripItem, type KpiStripItemProps, type KpiTone, type ProgressTone } from '@pms/ui';
import type { ReactNode } from 'react';

export interface KpiProps {
  /** What is counted. */
  label: string;
  /** The figure, or null when there is nothing to count yet (a dash is shown). Text, for a figure that is a word ("Tomorrow"). */
  value: number | string | null;
  /** After the figure: "%" or "of 8". */
  unit?: string | undefined;
  /** The line under the figure: a target, a pace or "No earlier period" in words. Always given (empty with a `delta`), so its line is reserved. */
  helper?: ReactNode;
  /** The change against the last period, drawn by the kit as a chip coloured by meaning (see `goodDirection`) with its comparison text. */
  delta?: KpiStripItemProps['delta'];
  /** Which way of `delta` is good news: up (the default), down for a count where a rise is bad (overdue, behind pace, at risk, off track), or none. */
  goodDirection?: DeltaProps['goodDirection'];
  /** The figure's definition, in an info tooltip after its label, never a subtitle. */
  info?: string | undefined;
  /** The colour of the big figure (and its percent sign), from its state; left out, the neutral ink. Chosen by `shared/status/kpiTone.ts`. */
  tone?: KpiTone | 'neutral' | undefined;
  /** Values for a trend line; leave out for a figure without one. Pass an empty array while there is no history, to keep the box. */
  trend?: readonly number[] | undefined;
  /** Values for a few small columns instead (a count by month), the last the current one. */
  columns?: readonly number[] | undefined;
  trendLabel?: string;
  /** A thin bar along the figure's bottom edge for a share of something (average progress, a stage's completion): named, and in tokens' tones. */
  meter?: { value: number; label: string; tone?: ProgressTone } | undefined;
  /** Where the records are, and what a screen reader says for the link. A figure with nothing behind it leaves both out. */
  href?: string | undefined;
  linkText?: string | undefined;
  loading?: boolean;
}

/** One figure of a summary strip: the number, how it compares, and the way to the records behind it. */
export function Kpi({ label, value, unit, helper, delta, goodDirection, info, tone = 'neutral', trend, columns, trendLabel, meter, href, linkText, loading = false }: KpiProps): ReactNode {
  return (
    <KpiStripItem
      {...(columns === undefined ? {} : { columns })}
      label={label}
      value={value ?? '—'}
      {...(typeof value === 'number' ? { countUp: true } : {})}
      {...(unit === undefined || value === null ? {} : { unit })}
      {...(helper === undefined ? {} : { helper })}
      {...(delta === undefined ? {} : { delta })}
      {...(goodDirection === undefined ? {} : { goodDirection })}
      {...(info === undefined ? {} : { info })}
      tone={tone}
      {...(trend === undefined ? {} : { trend })}
      {...(trendLabel === undefined ? {} : { trendLabel })}
      {...(meter === undefined ? {} : { meter })}
      {...(href === undefined ? {} : { href })}
      {...(linkText === undefined ? {} : { linkText })}
      loading={loading}
    />
  );
}
