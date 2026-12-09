import type { ReactNode } from 'react';
import styles from './stack.module.css';

/** Groups of a tab, a group-gap apart. `tour` is the guided tour's landmark on the box, when it carries one. */
export function Stack({ tour, children }: { tour?: string; children: ReactNode }): ReactNode {
  return (
    <div className={styles.stack} data-tour={tour}>
      {children}
    </div>
  );
}
