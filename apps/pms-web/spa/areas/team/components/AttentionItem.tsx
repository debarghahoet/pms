// One row of the team's attention list, shared by the page and its skeleton so both have the same boxes (docs/dev/workspace-ui.md
// section 7). One compact row, 56 high: a bare 16 glyph for the kind (no tile; red when what it says is overdue), the person's name over a
// muted line that says what, and a chevron. Neither line wraps: a long one fades out at the edge, and the whole text is the link's name.
// The whole row is one link. In the eager bundle with the skeleton: keep it small.
import { Icon, type IconName, Link, SkeletonBar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import type { WsTeamAttentionKind } from '@pms/contracts/api';
import type { AttentionRow } from '../route.ts';
import styles from './attention.module.css';

/** What each kind of item is drawn as. */
const KIND_ICON: Readonly<Record<WsTeamAttentionKind, IconName>> = {
  checkins_overdue: 'tasks',
  goals_not_updated: 'goal',
  reviews_waiting: 'clipboard',
  actions_overdue: 'calendar',
  goals_at_risk: 'goal',
  targets_behind: 'target',
};

/** A row while it loads: the same boxes, with bars where the words will be. Hidden from screen readers. */
export function AttentionItemSkeleton(): ReactNode {
  return (
    <li className={styles.row} aria-hidden="true">
      <div className={styles.rowLink} data-variant="standalone">
        <span className={styles.glyph} />
        <span className={styles.words}>
          <span className={styles.title}>
            <SkeletonBar width="60%" />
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
    <li className={styles.row}>
      {/* named by what it shows, name then what (WCAG 2.5.3); the space between the lines is for the label-in-name rule's reading of the text */}
      <Link variant="standalone" href={row.href} className={cx(styles.rowLink)}>
        <span className={styles.glyph} data-urgency={row.urgency ?? undefined} aria-hidden="true">
          <Icon name={KIND_ICON[row.kind]} size="sm" />
        </span>
        <span className={styles.words}>
          <span className={styles.title}>{row.title}</span>{' '}
          <span className={styles.meta}>{row.meta}</span>
        </span>
        <Icon name="chevron" direction="right" className={cx(styles.go)} />
      </Link>
    </li>
  );
}
