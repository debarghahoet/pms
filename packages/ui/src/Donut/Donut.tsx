import { type ReactElement, type ReactNode, useId } from 'react';
import { cx } from '../cx.ts';
import '../motion.css';
import { clampPercent } from '../ProgressBar/ProgressBar.tsx';
import styles from './Donut.module.css';

export type DonutTone = 'accent' | 'neutral' | 'positive' | 'warning' | 'danger';

export interface DonutProps {
  /** 0 to 100: how much of the ring is filled. Out-of-range and non-finite values are clamped. */
  value: number;
  /** Names the chart for assistive tech ("Goals completed"). */
  label: string;
  /** The figure in the middle. The rounded percentage ("60%") by default. */
  valueText?: string;
  /** A short line under the figure ("of 12 goals"). Keep it to a few words: the ring's middle is small. */
  caption?: ReactNode;
  /**
   * The chart in plain words. Read with the name. Defaults to the figure and caption ("60% of 12 goals"); give the
   * fuller sentence where there is one ("7 of 12 goals completed").
   */
  summary?: string;
  /** The ring's colour. accent by default. The figure always says the amount (never colour alone). */
  tone?: DonutTone;
  /** md: 128 px across (default); sm: 96 px. */
  size?: 'sm' | 'md';
  className?: string;
}

// The ring is drawn in its own units: a circle of radius 16 on a 36 grid, so `pathLength` of 100 makes a dash length a percentage.
const R = 16;
const GRID = 36;

/**
 * One value as a ring with its figure in the middle: pure SVG in a fixed square. The ring is an image
 * with a name and a summary; the figure and caption in the middle are its text. It fades in (opacity
 * only: a stroke cannot be moved by the compositor), and a new value redraws it without moving anything.
 */
export function Donut({ value, label, valueText, caption, summary, tone = 'accent', size = 'md', className }: DonutProps): ReactElement {
  const descriptionId = useId();
  const percent = clampPercent(value);
  const figure = valueText ?? `${Math.round(percent)}%`;
  return (
    <div
      className={cx(styles.root, className)}
      data-component="donut"
      data-tone={tone}
      data-size={size}
      role="img"
      aria-label={label}
      aria-describedby={descriptionId}
    >
      <svg className={styles.ring} data-motion="fade" viewBox={`0 0 ${GRID} ${GRID}`} aria-hidden="true" focusable="false">
        <circle className={styles.track} cx={GRID / 2} cy={GRID / 2} r={R} />
        {percent > 0 ? (
          <circle
            className={styles.arc}
            cx={GRID / 2}
            cy={GRID / 2}
            r={R}
            pathLength={100}
            strokeDasharray={`${percent} ${100 - percent}`}
            transform={`rotate(-90 ${GRID / 2} ${GRID / 2})`}
          />
        ) : null}
      </svg>
      <span className={styles.middle} aria-hidden="true">
        <span className={styles.figure}>{figure}</span>
        {caption ? <span className={styles.caption}>{caption}</span> : null}
      </span>
      <span id={descriptionId} hidden>{summary ?? (typeof caption === 'string' ? `${figure} ${caption}` : figure)}</span>
    </div>
  );
}
