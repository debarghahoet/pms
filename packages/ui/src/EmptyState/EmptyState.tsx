import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import { Placeholder, type PlaceholderSpec } from '../Placeholder/Placeholder.tsx';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** The one muted line: what is empty, in one plain sentence ("No goals yet."). */
  title: string;
  /** @deprecated Not drawn any more: an empty state is one line plus at most one action. Say it in `title`. Kept so call sites compile. */
  children?: ReactNode;
  /** The one action, only when the person can fix the emptiness and the page header does not offer it: a quiet Button or a Link. */
  action?: ReactNode;
  /** @deprecated Not drawn any more: at most one action. Kept so call sites compile. */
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
  /**
   * The static placeholder behind the line (ui-standards 4, Empty card), so an empty panel never looks blank. Always chosen, never a default: a
   * list's `{ kind: 'rows' }`, a chart's kind, or `{ kind: 'table', columns }` in the table's own columns. `false` for a state that sits
   * where one is drawn already (a table draws its own under the state it is given) or that has no room for one (a compact line).
   */
  placeholder: PlaceholderSpec | false;
  className?: string;
}

/** The empty state of a list or a panel: one muted, centred line (the title) and at most one action. */
export function EmptyState({ title, action, headingLevel = 3, reserveRows, bordered = false, placeholder, size = 'regular', className }: EmptyStateProps): ReactElement {
  const Heading = `h${headingLevel}` as const;
  const rows = reserveRows !== undefined && Number.isFinite(reserveRows) ? Math.max(0, Math.floor(reserveRows)) : 0;
  // every empty panel holds a placeholder (O-36), the one it is given
  const ghost = placeholder;
  return (
    <div
      className={cx(styles.root, className)}
      data-component="empty-state"
      data-bordered={bordered || undefined}
      data-size={size === 'compact' ? 'compact' : undefined}
      data-ghost={ghost === false ? undefined : ghost.kind}
      {...(rows > 0 ? { style: { '--empty-rows': rows } as CSSProperties } : {})}
    >
      {ghost === false ? null : ghost.kind === 'table' ? <Placeholder kind="table" columns={ghost.columns} withAction={Boolean(action)} /> : <Placeholder kind={ghost.kind} withAction={Boolean(action)} />}
      <div className={styles.message}>
        <Heading className={styles.title}>{title}</Heading>
      </div>
      {action ? <div className={styles.actions}>{action}</div> : null}
    </div>
  );
}
