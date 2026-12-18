// The small pieces the KPI screens are made of, as components so no screen carries its own copy of the styles.
import type { ReactNode } from 'react';
import styles from './kpis.module.css';

/** Quiet text in a row, a table or a drawer: 12 muted. */
export function Muted({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.muted}>{children}</span>;
}

/** Written text that keeps its line breaks and wraps. */
export function Written({ children }: { children: ReactNode }): ReactNode {
  return <p className={styles.text}>{children}</p>;
}

export interface BlockProps {
  title: string;
  /** The title's level: one below the heading that holds the block (a drawer's title is the level above 3). */
  level?: 3 | 4;
  children?: ReactNode;
}

/** A titled block of a drawer: a heading, then its content, 16 apart. */
export function Block({ title, level = 3, children }: BlockProps): ReactNode {
  const Heading = `h${level}` as const;
  return (
    <div className={styles.block}>
      <Heading className={styles.blockTitle}>{title}</Heading>
      {children}
    </div>
  );
}
