// Home's parts shared by the page and its skeleton, so both have the same boxes (docs/dev/workspace-ui.md §7). In the
// eager bundle with the skeleton, which ./area.ts imports: keep it small, and keep the cards' data code out of it.
import { CountUp, Icon, Link, SkeletonBar, StatusChip, type StatusTone, cx } from '@pms/ui';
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

/** A headline figure: the areas' shared summary figure (../_kit/Kpi.tsx), so a figure looks the same on every page. */
export { Kpi as Figure } from '../_kit/Kpi.tsx';

/** A count that moves up to its value, in a fixed box, for the counters. */
export function Count({ value }: { value: number }): ReactNode {
  return <CountUp value={value} />;
}
