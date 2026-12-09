import type { ReactNode } from 'react';
import styles from './scopeBar.module.css';

/** Who the figures cover, and the filters that change it. The skeleton gives a bar for the scope and the same filters. */
export function ScopeBar({ scope, children }: { scope: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className={styles.bar}>
      <p className={styles.scope}>{scope}</p>
      {children}
    </div>
  );
}
