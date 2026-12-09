// A line of the period's figures: its name and a mark of its own at one end, its bar under them and a muted line of detail.
// Shared by the goals, targets and earlier grades.
import type { ReactNode } from 'react';
import { Muted } from '../../components/layout.tsx';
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
        <span className={styles.name}>{name}</span>
        {aside}
      </div>
      {bar}
      {detail === undefined ? null : <Muted>{detail}</Muted>}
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
