// A line of the period's figures, a two-line list row 56 high: its name with a mark of its own at the end (a status, the period, a
// grade), and under them its bar beside a muted detail. Each line is one line; a long name fades at its edge. Shared by the goals,
// targets, 360 feedback and earlier grades.
import type { ReactNode } from 'react';
import styles from './context.module.css';

export interface FigureProps {
  name: string;
  /** At the head's end: a status or the period. */
  aside?: ReactNode;
  /** The bar under the head. */
  bar?: ReactNode;
  detail?: ReactNode;
}

export function Figure({ name, aside, bar, detail }: FigureProps): ReactNode {
  return (
    <li className={styles.figure}>
      <div className={styles.head}>
        <span className={styles.name} title={name}>{name}</span>
        {aside}
      </div>
      {bar === undefined && detail === undefined ? null : (
        <div className={styles.sub}>
          {bar === undefined ? null : <span className={styles.bar}>{bar}</span>}
          {detail === undefined ? null : <span className={styles.detail}>{detail}</span>}
        </div>
      )}
    </li>
  );
}

/** The list the figures stand in. */
export function FigureList({ children }: { children: ReactNode }): ReactNode {
  return (
    <ul className={styles.list} role="list">
      {children}
    </ul>
  );
}
