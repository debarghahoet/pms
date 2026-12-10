// The three pieces of text a goals row is made of: a name, a quiet line under it, and the pair stacked. Kept as
// components so no screen carries its own copy of the styles.
import type { ReactNode } from 'react';
import styles from './parts.module.css';

/** A goal's or a person's name, medium weight. */
export function Name({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.name}>{children}</span>;
}

/** Quiet text in a row, a list or a card: 12 muted. A paragraph when it stands alone. */
export function Muted({ children, as = 'span' }: { children: ReactNode; as?: 'span' | 'p' }): ReactNode {
  const Tag = as;
  return <Tag className={styles.muted}>{children}</Tag>;
}

/** Helper text in a form, or a note above a list: 13 muted, a paragraph. */
export function Note({ children }: { children: ReactNode }): ReactNode {
  return <p className={styles.note}>{children}</p>;
}

/** A name with its quiet line under it (a list row's, never a table cell's: a table cell is one line). */
export function Words({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.words}>{children}</span>;
}

/** A figure in a table or a list: tabular numerals. */
export function Figure({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.numbers}>{children}</span>;
}
