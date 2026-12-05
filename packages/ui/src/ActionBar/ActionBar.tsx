import { type ReactElement, type ReactNode, useRef } from 'react';
import { useBlockSizeProperty } from '../blockSize.ts';
import { cx } from '../cx.ts';
import styles from './ActionBar.module.css';

/** The sticky bar's measured size, on the root (11 §11.7 rule 7, *local*): the notice bar's lift below 600 px and part of the root's scroll padding. */
export const DOCK_OFFSET_PROPERTY = '--dock-offset';

export interface ActionBarProps {
  /** The primary action first, then any secondary ones: Buttons, in reading order (09 §9.2 verbs). */
  children: ReactNode;
  /** The quiet destructive action at the far end, such as "Discard draft". */
  end?: ReactNode;
  /**
   * Reserves a line for the autosave status (LS-3, 11 §11.9): "Saving…", "Saved 10:42 IST" or "Not saved: retrying",
   * and "" while there's nothing to say. It is a polite status region, there before its text changes (4.1.3).
   */
  status?: string;
  /** Words after the actions, such as "Ctrl+Enter submits". Hidden where the main pointer is touch. */
  hint?: string;
  /**
   * `sticky` (default): sticks to the bottom of the window while the form runs past it; below 600 px it is fixed to
   * the bottom of the window (M-02). `static`: in flow, for short forms that fit the window (SCR-10).
   */
  position?: 'sticky' | 'static';
  className?: string;
}

/**
 * CMP-22. The form's actions, present from the first paint and never inserted. The status line has its own row, so
 * its words never move a button. The sticky bar writes its size to `--dock-offset`: below 600 px the notice bar
 * rises above it, and the page keeps a focused field clear of both (2.4.11).
 */
export function ActionBar({ children, end, status, hint, position = 'sticky', className }: ActionBarProps): ReactElement {
  const bar = useRef<HTMLDivElement>(null);
  useBlockSizeProperty(DOCK_OFFSET_PROPERTY, () => (position === 'sticky' ? bar.current : null), position);
  return (
    <div className={cx(styles.root, className)} data-component="action-bar" data-position={position}>
      <div ref={bar} role="group" aria-label="Form actions" className={styles.bar}>
        {status === undefined ? null : <p role="status" className={styles.status}>{status}</p>}
        <div className={styles.row}>
          <div className={styles.actions}>{children}</div>
          {hint ? <span className={styles.hint}>{hint}</span> : null}
          {end ? <div className={styles.end}>{end}</div> : null}
        </div>
      </div>
    </div>
  );
}
