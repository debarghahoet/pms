// The vertical stack a tab is made of, and its skeleton too: the figures, the filters and the list, 24 apart, as the page's
// header is from its body.
import type { ReactNode } from 'react';
import styles from './list.module.css';

export function ViewStack({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.stack}>{children}</div>;
}
