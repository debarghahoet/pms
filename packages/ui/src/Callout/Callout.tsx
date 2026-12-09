import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './Callout.module.css';

export interface CalloutProps {
  /** The words: a value and its name ("$1,102 (60%)"). Short. */
  children: ReactNode;
  /** How far, in px, the pointer sits from the centre: a callout held inside a frame still points at its bar. */
  shift?: number;
  className?: string;
}

/** A dark pill with white text and a small pointer under it, for the one bar or point a chart is calling out. */
export function Callout({ children, shift = 0, className }: CalloutProps): ReactElement {
  return (
    <span className={cx(styles.root, className)} data-component="callout">
      {children}
      <span className={styles.pointer} aria-hidden="true" style={{ transform: `translateX(calc(-50% + ${shift}px))` }} />
    </span>
  );
}
