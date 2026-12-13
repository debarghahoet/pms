import { type CSSProperties, type ReactElement, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import { ONE_DECIMAL, clampPercent } from '../format.ts';
import '../motion.css';
import styles from './BarChart.module.css';
import { EmptyBody } from '../Placeholder/Placeholder.tsx';

export type BarTone = 'accent' | 'neutral' | 'positive' | 'warning' | 'danger';

export interface BarDatum {
  /** What the bar is ("Engineering", "On track"). Always visible text. */
  label: string;
  /** The amount. Negative and non-finite values count as 0. */
  value: number;
  /** The value in the caller's words ("8 of 12"). Defaults to the number, formatted for en-IN. */
  valueText?: string;
  /** The bar's colour. In bars, accent unless given; in a stacked bar, a different tone for each item in order. */
  tone?: BarTone;
}

export interface BarChartProps {
  /** Names the chart for assistive tech and as its heading in the page ("Goal status by team"). */
  label: string;
  /** The bars, top to bottom; in the stacked variant, the segments, start to end. */
  data: readonly BarDatum[];
  /** bars: one labelled horizontal bar each. stacked: one bar split into parts, with a legend. bars by default. */
  variant?: 'bars' | 'stacked';
  /** Bars only: the value a full bar stands for. The largest value by default, so the longest bar is full. */
  max?: number;
  /** The chart in a sentence ("Most goals are on track"). Read with the name; the rows and legend already carry every figure. */
  summary?: string;
  /** Shown instead of the chart when there is no data. */
  emptyText?: string;
  className?: string;
}

const STACK_TONES: readonly BarTone[] = ['accent', 'positive', 'warning', 'danger', 'neutral'];
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 0 });

const amount = (value: number): number => (Number.isFinite(value) ? Math.max(0, value) : 0);
const valueOf = (d: BarDatum): string => d.valueText ?? ONE_DECIMAL.format(amount(d.value));

/** The empty chart's box: a few rows' height, so a bar list with nothing in it still shows its ghost. */
const EMPTY_HEIGHT = 120;

/**
 * Horizontal bars with their labels and values in text, or one stacked bar for a breakdown with its
 * legend. Pure CSS and SVG-free: each bar is a track and a fill that slides in by transform. Every
 * figure is also text (beside the bar, or in the legend), so colour never carries it alone, and the
 * list is its own text summary. Rows have a fixed box: label and value on one line, the track under them.
 */
export function BarChart({ label, data, variant = 'bars', max, summary, emptyText = 'No data yet.', className }: BarChartProps): ReactElement {
  const summaryId = useId();
  const root = {
    className: cx(styles.root, className),
    'data-component': 'bar-chart',
    'data-variant': variant,
    'aria-label': label,
    ...(summary ? { 'aria-describedby': summaryId } : {}),
  } as const;
  const hint = summary ? <VisuallyHidden elementType="span" id={summaryId}>{summary}</VisuallyHidden> : null;

  if (data.length === 0) return <div {...root} role="group"><EmptyBody kind="bar" message={emptyText} minBlockSize={EMPTY_HEIGHT} />{hint}</div>;

  if (variant === 'stacked') {
    const total = data.reduce((sum, d) => sum + amount(d.value), 0);
    return (
      <div {...root} role="group">
        {/* the stack is decoration for the legend, which says every figure */}
        <div className={styles.stack} aria-hidden="true">
          <div className={styles.segments} style={{ gridTemplateColumns: data.filter((d) => amount(d.value) > 0).map((d) => `${amount(d.value)}fr`).join(' ') }}>
            {data.map((d, i) => (amount(d.value) > 0 ? (
              <span key={`${i}-${d.label}`} className={styles.segment} data-tone={d.tone ?? STACK_TONES[i % STACK_TONES.length]} />
            ) : null))}
          </div>
        </div>
        <ul className={styles.legend}>
          {data.map((d, i) => (
            <li key={`${i}-${d.label}`} className={styles.item}>
              <span className={styles.swatch} data-tone={d.tone ?? STACK_TONES[i % STACK_TONES.length]} aria-hidden="true" />
              <span className={styles.name}>{d.label}</span>
              <span className={styles.figure}>
                {valueOf(d)}
                {total > 0 ? <span className={styles.share}> ({percent.format(amount(d.value) / total)})</span> : null}
              </span>
            </li>
          ))}
        </ul>
        {hint}
      </div>
    );
  }

  const top = max !== undefined && Number.isFinite(max) && max > 0 ? max : Math.max(...data.map((d) => amount(d.value)));
  return (
    <div {...root} role="group">
      <ul className={styles.rows}>
        {data.map((d, i) => (
          <li key={`${i}-${d.label}`} className={styles.row} data-tone={d.tone ?? 'accent'}>
            <span className={styles.name}>{d.label}</span>
            <span className={styles.figure}>{valueOf(d)}</span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.fill} style={{ '--bar': `${top > 0 ? clampPercent((amount(d.value) / top) * 100) : 0}%` } as CSSProperties} />
            </span>
          </li>
        ))}
      </ul>
      {hint}
    </div>
  );
}
