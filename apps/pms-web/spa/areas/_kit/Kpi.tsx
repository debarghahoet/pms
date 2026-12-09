// The headline figure every area's summary strip is made of: the kit's StatTile in a card, its comparison line, an
// optional trend line, and a link that covers the whole card to the records the figure counts (UX rules 7 and 11).
// Its geometry is the same loading or loaded: the figure, the comparison and the link keep their lines. Small, because the
// areas' skeletons import it.
import { Card, Link, ProgressBar, type ProgressTone, Sparkline, SkeletonBar, StatTile, type StatTone, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './kit.module.css';

export interface KpiProps {
  /** What is counted. */
  label: string;
  /** The figure, or null when there is nothing to count yet (a dash is shown). Text, for a figure that is a word ("Tomorrow"). */
  value: number | string | null;
  /** After the figure: "%" or "of 8". */
  unit?: string | undefined;
  /** The comparison: a Delta, a target, a pace or "No earlier period" in words. Always given, so its line is reserved. */
  helper: ReactNode;
  tone?: StatTone;
  /** Values for a trend line; leave out for a tile without one. Pass an empty array while there is no history, to keep the box. */
  trend?: readonly number[] | undefined;
  trendLabel?: string;
  /** A bar under the figure for a share of something (average progress, a stage's completion): named, and in tokens' tones. */
  meter?: { value: number; label: string; tone?: ProgressTone } | undefined;
  /** Where the records are, and the link's words. A figure with nothing behind it leaves both out. */
  href?: string | undefined;
  linkText?: string | undefined;
  loading?: boolean;
}

/** One figure of a summary strip: the number, how it compares, and the way to the records behind it. */
export function Kpi({ label, value, unit, helper, tone = 'neutral', trend, trendLabel, meter, href, linkText, loading = false }: KpiProps): ReactNode {
  return (
    <Card padding="sm" className={cx(styles.kpi)}>
      <div className={styles.kpiBody}>
        <StatTile
          surface="none"
          label={label}
          value={value ?? '–'}
          {...(typeof value === 'number' ? { countUp: true } : {})}
          {...(unit === undefined ? {} : { unit })}
          helper={helper}
          tone={tone}
          loading={loading}
        />
        {trend === undefined ? null : (
          <div className={styles.spark} aria-hidden={trend.length < 2 || undefined}>
            <Sparkline values={trend} label={trendLabel ?? label} />
          </div>
        )}
        {meter === undefined ? null : loading ? (
          <SkeletonBar width="100%" />
        ) : (
          <ProgressBar label={meter.label} value={meter.value} hideLabel hideValue size="sm" tone={meter.tone ?? 'accent'} />
        )}
        {href === undefined || loading ? (
          <span className={styles.kpiLink}>{loading ? <SkeletonBar width="40%" /> : null}</span>
        ) : (
          <Link variant="standalone" goTo href={href} className={cx(styles.kpiLink, styles.kpiCover)}>
            {linkText ?? label}
          </Link>
        )}
      </div>
    </Card>
  );
}
