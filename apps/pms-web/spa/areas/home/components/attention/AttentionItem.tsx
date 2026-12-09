// One row of the attention list, shared by the page and its skeleton so both have the same boxes (docs/dev/workspace-ui.md
// section 7). In the eager bundle with the skeleton, which ../../area.ts imports: keep it small.
import { Icon, Link, SkeletonBar, StatusChip, type StatusTone, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import type { AttentionRow } from '../../route.ts';
import text from '../text.module.css';
import styles from './attention.module.css';

const KIND_TONE: Partial<Record<AttentionRow['kind'], StatusTone>> = { approvals_waiting: 'info', checkin: 'info' };

/** A row while it loads: the same boxes, with bars where the words will be. Hidden from screen readers. */
export function AttentionItemSkeleton(): ReactNode {
  return (
    <li className={styles.row} aria-hidden="true">
      <div className={styles.rowLink} data-variant="standalone">
        <span className={styles.kind}>
          <SkeletonBar width="80%" />
        </span>
        <span className={styles.words}>
          <span className={text.title}>
            <SkeletonBar width="60%" />
          </span>
          <span className={text.detail}>
            <SkeletonBar width="35%" />
          </span>
        </span>
      </div>
    </li>
  );
}

/** The kind as a chip, what to do, who or what it is about, when, and the whole row a link. */
export function AttentionItem({ row }: { row: AttentionRow }): ReactNode {
  return (
    <li className={cx(styles.row, 'motion-rise')}>
      <Link variant="standalone" href={row.href} className={cx(styles.rowLink)}>
        <span className={styles.kind}>
          <StatusChip tone={row.overdue ? 'danger' : (KIND_TONE[row.kind] ?? 'neutral')} {...(row.overdue ? { icon: 'triangle' as const } : {})}>
            {HOME_PAGE.attention.kind[row.kind]}
          </StatusChip>
        </span>
        <span className={styles.words}>
          <span className={text.title}>{row.title}</span>
          <span className={text.detail}>{row.detail ?? ''}</span>
        </span>
        <span className={styles.due} data-overdue={row.overdue}>
          {row.due ?? ''}
        </span>
        <Icon name="chevron" direction="right" className={cx(styles.go)} />
      </Link>
    </li>
  );
}
