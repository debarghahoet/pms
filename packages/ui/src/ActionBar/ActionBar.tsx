import { type ReactElement, type ReactNode, useRef } from 'react';
import { useBlockSizeProperty } from '../blockSize.ts';
import { cx } from '../cx.ts';
import styles from './ActionBar.module.css';

/**
 * The fixed bar's measured size, hairline included, on the root (11 §11.7 rule 7, *local*): the notice bar's bottom
 * edge, and part of `<main>`'s end padding and the root's scroll padding (AppShell).
 */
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
   * `fixed-bottom` (default): fixed to the bottom of the window at every width (AG-00's decision; 12 has it below
   * 600 px), its rows lined up with the form above it. `static`: in flow, for short forms that fit the window (SCR-10).
   * `drawer`: in flow, inside a drawer's footer, which supplies the padding; it adds nothing to `--dock-offset`.
   */
  position?: 'fixed-bottom' | 'static' | 'drawer';
  className?: string;
}

/**
 * CMP-22. The form's actions, present from the first paint and never inserted. The status line has its own row, so
 * its words never move a button. The fixed bar writes its size to `--dock-offset`: the notice bar sits on it, and
 * AppShell keeps the page's end and a focused field clear of both (2.4.11).
 */
export function ActionBar({ children, end, status, hint, position = 'fixed-bottom', className }: ActionBarProps): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  useBlockSizeProperty(DOCK_OFFSET_PROPERTY, () => (position === 'fixed-bottom' ? root.current : null), position);
  return (
    <div ref={root} className={cx(styles.root, className)} data-component="action-bar" data-position={position}>
      <div role="group" aria-label="Form actions" className={styles.bar}>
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
