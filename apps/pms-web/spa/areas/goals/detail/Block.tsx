// One section of the drawer's details: a heading one level under the drawer's title, then its content. Sections are 24 apart;
// what is inside one is closer.
import type { ReactNode } from 'react';
import styles from './detail.module.css';

export function Block({ title, children }: { title?: string; children: ReactNode }): ReactNode {
  return (
    <div className={styles.block}>
      {title === undefined ? null : <h3 className={styles.blockTitle}>{title}</h3>}
      {children}
    </div>
  );
}
