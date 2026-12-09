import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import styles from './StatusChip.module.css';

export type StatusTone = 'neutral' | 'info' | 'positive' | 'warning' | 'danger';

export interface StatusChipProps {
  /** The status in words. Always present: the tone and the shape only support it (never colour alone). */
  children: ReactNode;
  /** neutral by default; most statuses are neutral. */
  tone?: StatusTone;
  /** A 16 px shape before the word, from the kit's icons. Decorative. */
  icon?: IconName;
  className?: string;
}

/** A small status label: DESIGN.md's chip, 24 px high, a pill, with an optional shape before its word. */
export function StatusChip({ children, tone = 'neutral', icon, className }: StatusChipProps): ReactElement {
  return (
    <span className={cx(styles.root, className)} data-component="status-chip" data-tone={tone}>
      {icon ? <Icon name={icon} size="sm" /> : null}
      <span className={styles.text}>{children}</span>
    </span>
  );
}
