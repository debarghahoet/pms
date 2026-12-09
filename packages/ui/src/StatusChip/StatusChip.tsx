import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import styles from './StatusChip.module.css';

/**
 * The six kinds of state (ui-standards, "Every state has its own colour family and glyph"). Each has one hue and one shape, so a
 * chip's colour says what kind of state it is before the word is read, and colour is never the only signal.
 */
export type StateFamily = 'idle' | 'progress' | 'waiting' | 'good' | 'attention' | 'problem';

/** The shape of each family: not started or ended, in progress, waiting on someone else, done or good, needs attention, a problem. */
export const FAMILY_GLYPH: Readonly<Record<StateFamily, IconName>> = {
  idle: 'circle-dashed',
  progress: 'half-circle',
  waiting: 'hourglass',
  good: 'check',
  attention: 'triangle',
  problem: 'cross-circle',
};

export const STATE_FAMILIES = Object.keys(FAMILY_GLYPH) as readonly StateFamily[];

export interface StatusChipProps {
  /** The status in words. Always present: the family's colour and shape only support it (never colour alone). */
  children: ReactNode;
  /**
   * The state's family, from the SPA's one `stateTone` map (use its `StateChip`, so a screen never picks a colour). Without one the
   * chip is a plain neutral label with no shape: a kind of thing ("Admin", "Carried over"), not a state.
   */
  family?: StateFamily;
  className?: string;
}

/** A small status label: DESIGN.md's chip, 24 px high, a pill, with the family's shape before its word. */
export function StatusChip({ children, family, className }: StatusChipProps): ReactElement {
  return (
    <span className={cx(styles.root, className)} data-component="status-chip" data-family={family ?? 'plain'}>
      {family ? <Icon name={FAMILY_GLYPH[family]} size="sm" /> : null}
      <span className={styles.text}>{children}</span>
    </span>
  );
}
