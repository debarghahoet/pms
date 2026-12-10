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

/** Quiet text in a row, a table or a card: a period, a designation, a date. 12 muted. */
export function Muted({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.muted}>{children}</span>;
}

/** Helper text in a form: 13 muted. */
export function Note({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.note}>{children}</span>;
}

/** A table cell's words on one line: a name and, after it, a quiet word (a period, "of 20"). The cell fades what does not fit. */
export function Line({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.line}>{children}</span>;
}

/** A figure in tabular numerals. */
export function Figure({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.numbers}>{children}</span>;
}
