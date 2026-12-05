import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './DiffList.module.css';

interface ChangeBase {
  id: string;
  /** What changed: a pointer, an anchor, an operational value's name. */
  item: ReactNode;
  /** One optional line that says why or what it means. */
  note?: string;
  /** The settings variant (SCR-20): who and when, already formatted, for example "HR admin, Wed 24 Feb 10:12 IST". */
  by?: string;
}

export type Change =
  | (ChangeBase & { kind: 'added' | 'removed' })
  | (ChangeBase & { kind: 'changed'; from: ReactNode; to: ReactNode });

export interface DiffListProps {
  changes: readonly Change[];
  /** Shown when there are none, for example "No changes from version 3". */
  empty: string;
  className?: string;
}

function marker(c: Change): ReactNode {
  if (c.kind === 'changed') return <>Changed from {c.from} to {c.to}:</>;
  return c.kind === 'added' ? 'Added:' : 'Removed:';
}

/**
 * CMP-54. Each change starts with a word ("Added:", "Removed:", "Changed from … to …"), never a
 * colour alone (09 SCR-13). It renders with its version's data (LS-1).
 */
export function DiffList({ changes, empty, className }: DiffListProps): ReactElement {
  if (changes.length === 0) {
    return <p className={cx(styles.empty, className)} data-component="diff-list" data-empty="">{empty}</p>;
  }
  return (
    // role="list": Safari drops the list role when list-style is none
    <ul className={cx(styles.list, className)} data-component="diff-list" role="list">
      {changes.map((c) => (
        <li key={c.id} className={styles.change} data-kind={c.kind}>
          <span>
            <span className={styles.marker}>{marker(c)}</span> {c.item}
          </span>
          {c.note ? <span className={styles.meta}>{c.note}</span> : null}
          {c.by ? <span className={styles.meta}>{c.by}</span> : null}
        </li>
      ))}
    </ul>
  );
}
