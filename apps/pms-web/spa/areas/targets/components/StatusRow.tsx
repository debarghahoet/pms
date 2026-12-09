import type { ReactNode } from 'react';
import styles from './components.module.css';

/** A row that holds a control's height whether or not it has anything in it: chips (or a person) at the start, a trend at the end. */
export function StatusRow({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.status}>{children}</div>;
}
