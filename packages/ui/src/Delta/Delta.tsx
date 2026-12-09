import { type ReactElement } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Delta.module.css';

export interface DeltaProps {
  /** The change against the last period: positive is up, negative is down, 0 is no change. */
  value: number;
  /** What the number counts: "points", "goals", or "%" (which sits against the number). Left out, just the number. */
  unit?: string;
  /** The comparison, in words: "vs last cycle". Shown muted after the change, and read with it. */
  period?: string;
  /**
   * Which way is good news. up: a rise is positive and a fall is a warning (completion, score).
   * down: the other way round (overdue items). none: no judgement, shown in the neutral colour. up by default.
   */
  goodDirection?: 'up' | 'down' | 'none';
  /** Intl options for the number. At most one decimal place by default. */
  format?: Intl.NumberFormatOptions;
  className?: string;
}

type Direction = 'up' | 'down' | 'flat';
const WORD = { up: 'Up', down: 'Down', flat: 'No change' } as const satisfies Record<Direction, string>;

/**
 * A change against the last period as a tinted pill, in three redundant forms: an arrow (up and to the right, or down and to the
 * left), a sign, and words ("up 4 points"). Colour only adds the judgement, never the information. Its line keeps one line's height and
 * tabular numerals, so a new figure moves nothing.
 */
export function Delta({ value, unit, period, goodDirection = 'up', format, className }: DeltaProps): ReactElement {
  const amount = Number.isFinite(value) ? value : 0;
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 1, ...format };
  const number = new Intl.NumberFormat('en-IN', options);
  // judged on what is shown: a change that rounds to zero reads as no change
  const direction: Direction = number.format(Math.abs(amount)) === number.format(0) ? 'flat' : amount > 0 ? 'up' : 'down';
  const tone = direction === 'flat' || goodDirection === 'none' ? 'neutral' : (direction === goodDirection ? 'positive' : 'danger');
  const size = number.format(Math.abs(amount));
  const withUnit = (n: string): string => (unit ? (unit === '%' ? `${n}${unit}` : `${n} ${unit}`) : n);
  const sign = direction === 'up' ? '+' : direction === 'down' ? '−' : '';
  const spoken = direction === 'flat' ? WORD.flat : `${WORD[direction]} ${withUnit(size)}`;
  return (
    <span className={cx(styles.root, className)} data-component="delta" data-direction={direction} data-tone={tone}>
      <span className={styles.pill}>
        <span className={styles.change} aria-hidden="true">{direction === 'flat' ? WORD.flat : `${sign}${withUnit(size)}`}</span>
        <Icon name={direction === 'flat' ? 'dash' : direction === 'up' ? 'arrow-up-right' : 'arrow-down-left'} size="sm" />
      </span>
      <VisuallyHidden elementType="span">{spoken}</VisuallyHidden>
      {period ? <span className={styles.period}>{period}</span> : null}
    </span>
  );
}
