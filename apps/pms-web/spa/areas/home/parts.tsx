// Home's parts shared by the page and its skeleton, so both have the same boxes (docs/dev/workspace-ui.md §7). In the
// eager bundle with the skeleton, which ./area.ts imports: keep it small, and keep the cards' data code out of it.
import { Card, CountUp, Icon, Link, Sparkline, SkeletonBar, StatTile, StatusChip, type StatTone, type StatusTone, cx } from '@pms/ui';
import type { CSSProperties, ReactNode } from 'react';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import type { AttentionRow } from './model.ts';

const KIND_TONE: Partial<Record<AttentionRow['kind'], StatusTone>> = { approvals_waiting: 'info', checkin: 'info' };

/**
 * One row of the attention list: the kind as a chip, what to do, who or what it is about, when, and the whole row a link.
 * `null` is the row while it loads: the same boxes, with bars where the words will be.
 */
export function AttentionItem({ row, index }: { row: AttentionRow | null; index: number }): ReactNode {
  if (row === null) {
    return (
      <li className={styles.row} aria-hidden="true">
        <div className={cx(styles.rowLink)} data-variant="standalone">
          <span className={styles.kind}>
            <SkeletonBar width="80%" />
          </span>
          <span className={styles.words}>
            <span className={styles.rowTitle}>
              <SkeletonBar width="60%" />
            </span>
            <span className={styles.rowDetail}>
              <SkeletonBar width="35%" />
            </span>
          </span>
        </div>
      </li>
    );
  }
  return (
    <li className={cx(styles.row, 'motion-rise')} style={{ '--index': index } as CSSProperties}>
      <Link variant="standalone" href={row.href} className={cx(styles.rowLink)}>
        <span className={styles.kind}>
          <StatusChip tone={row.overdue ? 'danger' : (KIND_TONE[row.kind] ?? 'neutral')} {...(row.overdue ? { icon: 'triangle' as const } : {})}>
            {HOME_PAGE.attention.kind[row.kind]}
          </StatusChip>
        </span>
        <span className={styles.words}>
          <span className={styles.rowTitle}>{row.title}</span>
          <span className={styles.rowDetail}>{row.detail ?? ''}</span>
        </span>
        <span className={styles.due} data-overdue={row.overdue}>
          {row.due ?? ''}
        </span>
        <Icon name="chevron" direction="right" className={cx(styles.go)} />
      </Link>
    </li>
  );
}

export interface FigureProps {
  /** What is counted. */
  label: string;
  /** The figure, or null when there is nothing to count yet (a dash is shown). */
  value: number | null;
  /** After the figure: "%" or "of 8". */
  unit?: string | undefined;
  /** The comparison: a Delta, or "No earlier period" in words. Always given, so its line is reserved. */
  helper: ReactNode;
  tone?: StatTone;
  /** Weekly values for a trend line. Pass an array (empty when there is no history) to reserve the line's box; leave it out for a tile without one. */
  trend?: readonly number[] | undefined;
  trendLabel?: string;
  /** Where the figure's records are, and the link's words. */
  href?: string;
  linkText?: string;
  loading?: boolean;
}

/**
 * A headline figure: the kit's StatTile in a card, its trend line, and a link that covers the card to the records
 * behind it (rule 11). Its geometry is the same loading or loaded.
 */
export function Figure({ label, value, unit, helper, tone = 'neutral', trend, trendLabel, href, linkText, loading = false }: FigureProps): ReactNode {
  return (
    <Card padding="sm" className={cx(styles.figure)}>
      <div className={styles.figureBody}>
        <StatTile
          surface="none"
          label={label}
          value={value ?? '–'}
          {...(value === null ? {} : { countUp: true })}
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
        {href === undefined || loading ? (
          <span className={styles.summary}>{loading ? <SkeletonBar width="40%" /> : null}</span>
        ) : (
          <Link variant="standalone" goTo href={href} className={cx(styles.figureLink)}>
            {linkText ?? HOME_PAGE.tiles.open(label)}
          </Link>
        )}
      </div>
    </Card>
  );
}

/** A count that moves up to its value, in a fixed box, for the counters. */
export function Count({ value }: { value: number }): ReactNode {
  return <CountUp value={value} />;
}
