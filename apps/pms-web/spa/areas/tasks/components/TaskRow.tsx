// One task of the list (12 CMP-47), one compact row 56 high: a bare 16 glyph for where the task stands (amber when it is due within two
// days, red when late, as on Home), its verb and object as the row's one link over a muted line of what differs from row to row and the
// due date, said once. Neither line wraps: a long one fades out at its edge. The link is named by what it shows (WCAG 2.5.3) and
// described by the whole sentence. Shared by the page and its skeleton, so both have the same boxes.
import { Icon, Link, SkeletonBar, cx } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import type { TaskRowData } from '../model.ts';
import styles from '../tasks.module.css';

export interface TaskRowProps {
  row: TaskRowData;
  /** A check-in not started can be opened (API-012 starts it). False in read-only mode and while viewing as someone. */
  canStart: boolean;
  /** The visible words that say why a check-in can't be started now, when the page has them (the view-only bar). */
  heldReasonId?: string | undefined;
}

/** A row while the list loads: the same boxes, with bars where the words will be. */
export function TaskRowSkeleton(): ReactNode {
  return (
    <li className={styles.row} aria-hidden="true">
      <div className={styles.rowLink}>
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

export function TaskRow({ row, canStart, heldReasonId }: TaskRowProps): ReactNode {
  const descriptionId = useId();
  const opens = canStart || !row.starts;
  const words = (
    <>
      <span className={styles.glyph} data-urgency={row.urgency} aria-hidden="true">
        <Icon name={row.glyph} size="sm" />
      </span>
      {/* the space between the lines is how axe's label-content-name-mismatch reads the visible words as two */}
      <span className={styles.words}>
        <span className={styles.title}>{row.title}</span>{' '}
        <span className={styles.meta}>{row.meta}</span>
      </span>
    </>
  );
  return (
    <li className={cx(styles.row, 'motion-rise')}>
      <span id={descriptionId} hidden>
        {row.description}
      </span>
      {opens ? (
        <Link variant="standalone" href={row.href} aria-describedby={descriptionId} className={cx(styles.rowLink)}>
          {words}
        </Link>
      ) : (
        // starting is a write the PMS refuses now: the row is words, and says why where it can
        <div className={styles.rowLink} aria-label={row.title} role="group" aria-describedby={heldReasonId ? `${descriptionId} ${heldReasonId}` : descriptionId}>
          {words}
        </div>
      )}
    </li>
  );
}
