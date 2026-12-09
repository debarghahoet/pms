import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './Timeline.module.css';

export interface TimelineEntry {
  /** A stable key. */
  id: string;
  /** What happened ("Progress updated to 60%"). */
  title: ReactNode;
  /** A muted line: who and when, already formatted ("Tech Manager A · 12 Feb 2027"). */
  meta?: ReactNode;
  /** The detail: a comment, a note, a before and after. */
  body?: ReactNode;
}

export interface TimelineProps {
  /** Names the list for assistive tech ("Update history"). */
  label: string;
  /** In the order to show them; the caller decides newest first or oldest first. */
  entries: readonly TimelineEntry[];
  /** Shown in place of the list when there are no entries (an EmptyState, or a sentence). */
  empty?: ReactNode;
  className?: string;
}

/** A vertical history: an ordered list of entries on a rail, each with a title, a meta line and a body. */
export function Timeline({ label, entries, empty, className }: TimelineProps): ReactElement {
  if (entries.length === 0 && empty !== undefined) {
    return <div className={cx(styles.empty, className)} data-component="timeline" data-empty="true">{empty}</div>;
  }
  return (
    // role="list": Safari drops a list's semantics when its markers are removed
    <ol className={cx(styles.root, className)} data-component="timeline" role="list" aria-label={label}>
      {entries.map((entry) => (
        <li key={entry.id} className={styles.entry}>
          <span className={styles.marker} aria-hidden="true" />
          <div className={styles.content}>
            <div className={styles.head}>
              <span className={styles.title}>{entry.title}</span>
              {entry.meta ? <span className={styles.meta}>{entry.meta}</span> : null}
            </div>
            {entry.body ? <div className={styles.body}>{entry.body}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
