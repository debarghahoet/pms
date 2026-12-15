import { type CSSProperties, type ReactElement, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import { shareOf } from '../chartMath.ts';
import '../motion.css';
import styles from './SegmentBar.module.css';

export interface SegmentDatum {
  /** What the part is ("Finished"). Always visible, in the legend. */
  label: string;
  /** The amount; negative and non-finite values count as 0. */
  value: number;
}

export interface SegmentBarProps {
  /** Names the chart for assistive tech ("Reviews by step"). */
  label: string;
  /** The parts. The first is solid indigo, the second mint, the rest pale with a hatch. */
  data: readonly SegmentDatum[];
  /** The chart in plain words, read with the name (as the group's description); the legend already says every figure. */
  summary?: string;
  /** Height of the columns' track, from the layout's tokens: a number of 8 px steps (default 12 = 96). */
  className?: string;
}

const amount = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);
const TONES = ['primary', 'secondary'] as const;

/**
 * Proportions side by side: one column per part, as tall as its share of the whole, standing on one baseline, with its percentage
 * above it and a legend of square marks under it. The first is solid indigo, the second mint, the rest pale and hatched. The
 * legend names every part and its percentage, so colour never carries a share alone.
 */
export function SegmentBar({ label, data, summary, className }: SegmentBarProps): ReactElement {
  const total = data.reduce((sum, d) => sum + amount(d.value), 0);
  const largest = Math.max(1, ...data.map((d) => amount(d.value)));
  const summaryId = useId();
  const tone = (i: number): 'primary' | 'secondary' | 'soft' => TONES[i] ?? 'soft';
  return (
    <div className={cx(styles.root, className)} data-component="segment-bar" role="group" aria-label={label} {...(summary ? { 'aria-describedby': summaryId } : {})}>
      <ul className={styles.columns} style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}>
        {data.map((d, i) => (
          <li key={d.label} className={styles.column}>
            <span className={styles.percent}>{shareOf(amount(d.value), total)}%</span>
            <span className={styles.well}>
              <span className={styles.gap} style={{ flexGrow: largest - amount(d.value) } as CSSProperties} />
              <span className={styles.bar} data-tone={tone(i)} style={{ flexGrow: amount(d.value) } as CSSProperties} />
            </span>
          </li>
        ))}
      </ul>
      <ul className={styles.legend}>
        {data.map((d, i) => (
          <li key={d.label} className={styles.item}>
            <span className={styles.swatch} data-tone={tone(i)} aria-hidden="true" />
            {`${d.label} ${amount(d.value)}`}
          </li>
        ))}
      </ul>
      {summary ? (
        <VisuallyHidden elementType="span" id={summaryId}>
          {summary}
        </VisuallyHidden>
      ) : null}
    </div>
  );
}
