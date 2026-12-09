import { SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './overview.module.css';

/** A chart while it loads: the chart itself, hidden, so its box is the loaded one, and a bar where it will be. */
export function Ghost({ ready, children }: { ready: boolean; children: ReactNode }): ReactNode {
  if (ready) return children;
  return (
    <div className={styles.ghost}>
      <div className={styles.ghostContent} aria-hidden="true" inert>
        {children}
      </div>
      <div className={styles.ghostBar} aria-hidden="true">
        <SkeletonBar width="100%" />
      </div>
    </div>
  );
}
