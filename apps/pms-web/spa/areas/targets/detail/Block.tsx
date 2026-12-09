import type { ReactNode } from 'react';
import styles from './detail.module.css';

/** A section of the drawer: its `<h3>` (the drawer's title is the `<h2>`) and its content, 12 apart. */
export function Block({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return (
    <div className={styles.block}>
      <h3 className={styles.blockTitle}>{title}</h3>
      {children}
    </div>
  );
}
