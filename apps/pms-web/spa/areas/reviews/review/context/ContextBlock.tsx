// One row of the "This period" card: its name at the start and its value at the end (a muted "None yet" when there is nothing), and
// under them the detail when there is some. Shared by the goals, targets, 360 feedback and earlier grades.
import type { ReactNode } from 'react';
import { Muted } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import styles from './context.module.css';

export interface ContextBlockProps {
  name: string;
  /** The row's one figure; leave it out for a row with nothing yet. */
  value?: string | undefined;
  /** The lines behind the figure. */
  children?: ReactNode;
}

export function ContextBlock({ name, value, children }: ContextBlockProps): ReactNode {
  return (
    <section className={styles.block} aria-label={name}>
      <div className={styles.blockHead}>
        <span className={styles.blockName}>{name}</span>
        {value === undefined ? <Muted>{REVIEWS.review.context.noneYet}</Muted> : <span className={styles.blockValue}>{value}</span>}
      </div>
      {value === undefined ? null : children}
    </section>
  );
}
