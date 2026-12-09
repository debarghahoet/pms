// The text styles of a target's words, as components so no screen reaches into another's CSS module: a stack of lines, a
// name, a muted line and a figure.
import type { ReactNode } from 'react';
import styles from './components.module.css';

/** Lines of text one above the other, 2 apart. */
export function Words({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.words}>{children}</span>;
}

/** A person's or a target's name: medium weight. */
export function Name({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.name}>{children}</span>;
}

/** A secondary line: a period, a designation, a date. */
export function Muted({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.muted}>{children}</span>;
}

/** A figure in tabular numerals. */
export function Figure({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.numbers}>{children}</span>;
}
