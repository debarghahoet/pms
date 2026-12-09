import type { ReactNode } from 'react';
import styles from './muted.module.css';

/** Secondary words: a paragraph beside a chart, or a span inside a row. */
export function Muted({ as: Root = 'span', children }: { as?: 'p' | 'span'; children: ReactNode }): ReactNode {
  return <Root className={styles.muted}>{children}</Root>;
}
