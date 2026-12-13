// The one row for a task: Home's "Needs your attention", My tasks' "Open tasks" and My team's attention list all draw their items with it, so the same
// item never looks two ways. A list row of the standards: 56 high for two lines, a bare 16 glyph for the item's module in muted ink (amber when due within two
// days, red when late: the one place urgency shows), the 14 title (what to do, said once) over the 12 muted meta line (the kind and the date, said once), and a
// chevron at the end, the one trailing affordance. Neither line wraps: a long one fades out at its edge, and the link's name carries the whole text (WCAG
// 2.5.3), described by a longer sentence where the caller has one. The whole row is the one link. A row that cannot open now (a check-in not allowed to
// start while viewing as someone) is the same boxes as words, with no chevron. Shared by the lists and their skeletons, so both have the same boxes.
// In the eager bundles of the areas that use it: keep it small.
import { Icon, type IconName, Link, SkeletonBar, cx } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import styles from './taskRow.module.css';

export type TaskUrgency = 'soon' | 'overdue';

export interface TaskRowProps {
  /** Where the row opens; none, and the row is words (and says why through `describedBy`). */
  href?: string | undefined;
  /** What to do, said once. */
  title: string;
  /** Under it: the kind, then the date, said once. */
  meta: string;
  /** The item's module glyph (`TASK_GLYPH`). */
  glyph: IconName;
  /** Past its date, or due within two days; null or none keeps the muted ink. */
  urgency?: TaskUrgency | null | undefined;
  /** A fuller sentence for a screen reader, as the link's description. */
  description?: string | undefined;
  /** The ids of other visible words that explain the row, after its description. */
  describedBy?: string | undefined;
}

/** A row while its list loads: the same boxes, with bars where the words will be. Hidden from screen readers. */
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
        <span />
      </div>
    </li>
  );
}

export function TaskRow({ href, title, meta, glyph, urgency, description, describedBy }: TaskRowProps): ReactNode {
  const descriptionId = useId();
  const described = [description === undefined ? null : descriptionId, describedBy ?? null].filter((id): id is string => id !== null).join(' ');
  const words = (
    <>
      <span className={styles.glyph} data-urgency={urgency ?? undefined} aria-hidden="true">
        <Icon name={glyph} size="sm" />
      </span>
      {/* the space between the lines is how axe's label-content-name-mismatch reads the visible words as two */}
      <span className={styles.words}>
        <span className={styles.title}>{title}</span>{' '}
        <span className={styles.meta}>{meta}</span>
      </span>
    </>
  );
  return (
    <li className={styles.row}>
      {description === undefined ? null : (
        <span id={descriptionId} hidden>
          {description}
        </span>
      )}
      {href === undefined ? (
        <div className={styles.rowLink} role="group" aria-label={title} {...(described === '' ? {} : { 'aria-describedby': described })}>
          {words}
          <span />
        </div>
      ) : (
        <Link variant="standalone" href={href} className={cx(styles.rowLink)} {...(described === '' ? {} : { 'aria-describedby': described })}>
          {words}
          <Icon name="chevron" direction="right" className={cx(styles.go)} />
        </Link>
      )}
    </li>
  );
}
