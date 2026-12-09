import type { ReactElement, ReactNode } from 'react';
import { Group } from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './Toolbar.module.css';

export interface ToolbarProps {
  /** Names the row for assistive technology: what it filters or acts on ("Goal filters"). */
  'aria-label': string;
  /** The start slot: filters and search, in reading order. */
  start?: ReactNode;
  /** The end slot: the list's actions, such as its one primary button. */
  end?: ReactNode;
  /** More start-slot content, after `start`: for writing the filters as children. */
  children?: ReactNode;
  className?: string;
}

/**
 * The row of filters and actions above a list. Controls sit 8 apart inside a slot and the two
 * slots 16 apart (DESIGN.md's toolbar ladder); on a narrow screen the controls wrap, and the end
 * slot drops to its own line, with the same gaps. Controls align on their bottom edge, so a
 * labelled field and a button share a baseline row.
 *
 * It is a named group, not an ARIA toolbar: that pattern takes the arrow keys for moving between
 * controls, which a search field or a select in the row needs for itself, so every control here
 * stays an ordinary tab stop.
 */
export function Toolbar({ start, end, children, className, ...props }: ToolbarProps): ReactElement {
  const hasStart = start !== undefined || children !== undefined;
  return (
    <Group aria-label={props['aria-label']} className={cx(styles.root, className)} data-component="toolbar">
      {hasStart ? <div className={styles.slot} data-slot="start">{start}{children}</div> : null}
      {end !== undefined ? <div className={styles.slot} data-slot="end">{end}</div> : null}
    </Group>
  );
}
