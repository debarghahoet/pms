// One row of the attention list, shared by the page and its skeleton so both have the same boxes (docs/dev/workspace-ui.md
// section 7). One compact row, 56 high: a bare 16 glyph for the kind (no tile: a tile marks a card's header), the title (what to do, said once) over a muted meta line, how soon
// at the end, and a chevron. Neither line wraps: a long one fades out at the edge, and the whole text is the link's name. The whole
// row is one link. In the eager bundle with the skeleton, which ../../area.ts imports: keep it small.
import { Icon, type IconName, Link, SkeletonBar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import type { AttentionRow } from '../../route.ts';
import styles from './attention.module.css';

/** What each kind of item is drawn as. */
const KIND_ICON: Readonly<Record<AttentionRow['kind'], IconName>> = {
  feedback_to_give: 'message',
  self_review: 'clipboard',
  review_acknowledge: 'clipboard',
  assessments_waiting: 'clipboard',
  key_result_stale: 'goal',
  goal_returned: 'goal',
  approvals_waiting: 'goal',
  target_behind: 'target',
  action_items_due: 'calendar',
  meeting_soon: 'calendar',
  checkin: 'tasks',
};

/** A row while it loads: the same boxes, with bars where the words will be. Hidden from screen readers. */
export function AttentionItemSkeleton(): ReactNode {
  return (
    <li className={styles.row} aria-hidden="true">
      <div className={styles.rowLink} data-variant="standalone">
        <span className={styles.glyph} />
        <span className={styles.words}>
          <span className={styles.title}>
            <SkeletonBar width="70%" />
          </span>
          <span className={styles.meta}>
            <SkeletonBar width="40%" />
          </span>
        </span>
      </div>
    </li>
  );
}

export function AttentionItem({ row }: { row: AttentionRow }): ReactNode {
  return (
    <li className={cx(styles.row, 'motion-rise')}>
      <Link variant="standalone" href={row.href} className={cx(styles.rowLink)} aria-label={`${row.title}. ${row.meta}${row.relative === null ? '' : `, ${row.relative}`}`}>
        <span className={styles.glyph} data-urgency={row.urgency ?? undefined} aria-hidden="true">
          <Icon name={KIND_ICON[row.kind]} size="sm" />
        </span>
        <span className={styles.words} aria-hidden="true">
          <span className={styles.title}>{row.title}</span>
          <span className={styles.meta}>{row.meta}</span>
        </span>
        <span className={styles.relative} data-urgency={row.urgency ?? undefined} aria-hidden="true">
          {row.relative ?? ''}
        </span>
        <Icon name="chevron" direction="right" className={cx(styles.go)} />
      </Link>
    </li>
  );
}
