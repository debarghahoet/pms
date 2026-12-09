import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** What is empty, in plain words ("No goals yet"). */
  title: string;
  /** One or two sentences: why it is empty and what the action does. */
  children?: ReactNode;
  /** The one primary action, as a Button or a Link. */
  action?: ReactNode;
  /** An optional quieter second action. */
  secondaryAction?: ReactNode;
  /** The title's heading level, so it fits the page's outline. Default 3. */
  headingLevel?: 2 | 3 | 4;
  /**
   * Reserve the block size of this many 40 px list rows, so the area is as tall empty as it was
   * loading or will be filled (a DataTable's skeleton is its header plus 5 rows: pass 6).
   */
  reserveRows?: number;
  /** A hairline card around it, for an empty area that stands alone. Off inside a Card or a DataTable. */
  bordered?: boolean;
  /**
   * regular (default): centred, for an area that is empty on its own. compact: the words on the start side and the action
   * at the end, in one row from 600 px (stacked below), for a card on a dashboard that has nothing in it yet.
   */
  size?: 'regular' | 'compact';
  className?: string;
}

/** The designed empty state of a list or a panel: a title, a sentence, one clear primary action. */
export function EmptyState({ title, children, action, secondaryAction, headingLevel = 3, reserveRows, bordered = false, size = 'regular', className }: EmptyStateProps): ReactElement {
  const Heading = `h${headingLevel}` as const;
  const rows = reserveRows !== undefined && Number.isFinite(reserveRows) ? Math.max(0, Math.floor(reserveRows)) : 0;
  return (
    <div
      className={cx(styles.root, className)}
      data-component="empty-state"
      data-bordered={bordered || undefined}
      data-size={size === 'compact' ? 'compact' : undefined}
      {...(rows > 0 ? { style: { '--empty-rows': rows } as CSSProperties } : {})}
    >
      <div className={styles.message}>
        <Heading className={styles.title}>{title}</Heading>
        {children ? <p className={styles.body}>{children}</p> : null}
      </div>
      {action || secondaryAction ? (
        <div className={styles.actions}>
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
