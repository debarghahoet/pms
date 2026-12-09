import { type CSSProperties, type ReactElement, useId } from 'react';
import { cx } from '../cx.ts';
import { clampPercent } from '../format.ts';
import styles from './ProgressBar.module.css';

export type ProgressTone = 'accent' | 'neutral' | 'positive' | 'warning' | 'danger';

export interface ProgressBarProps {
  /** What is progressing ("Reach 500 sign-ups"). Always the accessible name; visible unless `hideLabel`. */
  label: string;
  /** 0 to 100. Out-of-range and non-finite values are clamped. */
  value: number;
  /** The value in words ("12 of 20"). Defaults to the rounded percentage ("60%"). Shown and announced. */
  valueText?: string;
  /** Hide the visible label where the row already names the thing (a table or tree row). */
  hideLabel?: boolean;
  /** Hide the visible value text; it is still announced. */
  hideValue?: boolean;
  /** The fill's colour. accent by default. The value text always says the amount (never colour alone). */
  tone?: ProgressTone;
  /** md: an 8 px track (default); sm: 4 px, for rows. */
  size?: 'sm' | 'md';
  /** 0 to 100: where the bar should be by now (the share of the period gone). Drawn as a tick across the track; the amount stays in `valueText`. */
  tick?: number;
  className?: string;
}

/**
 * A determinate progress bar (`role="progressbar"`). The value text has a reserved width in tabular
 * numerals, so a changing value moves nothing; the fill slides inside a track of fixed size, by
 * transform alone, at --motion-slow (no motion under reduced motion).
 */
export function ProgressBar({ label, value, valueText, hideLabel = false, hideValue = false, tone = 'accent', size = 'md', tick, className }: ProgressBarProps): ReactElement {
  const labelId = useId();
  const percent = clampPercent(value);
  const text = valueText ?? `${Math.round(percent)}%`;
  return (
    <div
      className={cx(styles.root, className)}
      data-component="progress-bar"
      data-tone={tone}
      data-size={size}
      data-label={hideLabel ? 'hidden' : 'shown'}
      data-value={hideValue ? 'hidden' : 'shown'}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-valuetext={text}
      {...(hideLabel ? { 'aria-label': label } : { 'aria-labelledby': labelId })}
    >
      {hideLabel ? null : <span className={styles.label} id={labelId}>{label}</span>}
      {hideValue ? null : <span className={styles.value} aria-hidden="true">{text}</span>}
      <span className={styles.rail}>
        <span className={styles.track}>
          <span className={styles.fill} style={{ '--bar': `${percent}%` } as CSSProperties} />
        </span>
        {tick === undefined ? null : <span className={styles.tick} data-part="tick" aria-hidden="true" style={{ '--tick': `${clampPercent(tick)}%` } as CSSProperties} />}
      </span>
    </div>
  );
}
