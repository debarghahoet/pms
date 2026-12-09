// The three pieces of text a goals row is made of: a name, a quiet line under it, and the pair stacked. Kept as
// components so no screen carries its own copy of the styles.
import type { ReactNode } from 'react';
import styles from './parts.module.css';

/** A goal's or a person's name, medium weight. */
export function Name({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.name}>{children}</span>;
}

/** Quiet, smaller text: a second line, a note, a count. A paragraph when it stands alone. */
export function Muted({ children, as = 'span' }: { children: ReactNode; as?: 'span' | 'p' }): ReactNode {
  const Tag = as;
  return <Tag className={styles.muted}>{children}</Tag>;
}

/** A name with its quiet line under it. */
export function Words({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.words}>{children}</span>;
}

/** A figure in a table or a list: tabular numerals. */
export function Figure({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.numbers}>{children}</span>;
}
