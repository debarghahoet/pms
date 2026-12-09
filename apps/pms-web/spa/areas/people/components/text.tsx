// The pieces of text the people area is made of, as components so no screen carries its own copy of the styles: a name,
// a quiet line, text that wraps, and the pair stacked.
import type { ReactNode } from 'react';
import styles from './text.module.css';

/** A person's or a department's name, medium weight. */
export function Name({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.name}>{children}</span>;
}

/** Quiet, smaller text: a second line, a note. A paragraph when it stands alone. */
export function Muted({ children, as = 'span', id, role }: { children: ReactNode; as?: 'span' | 'p'; id?: string; role?: 'status' }): ReactNode {
  const Tag = as;
  return (
    <Tag className={styles.muted} {...(id === undefined ? {} : { id })} {...(role === undefined ? {} : { role })}>
      {children}
    </Tag>
  );
}

/** Body text that wraps instead of being cut: a cell's value. */
export function Wrap({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.text}>{children}</span>;
}

/** A name with its quiet line under it. */
export function Words({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.words}>{children}</span>;
}
