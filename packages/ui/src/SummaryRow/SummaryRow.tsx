import { type ReactElement, type ReactNode, useRef } from 'react';
import { Card } from '../Card/Card.tsx';
import { cx } from '../cx.ts';
import { InfoTip } from '../InfoTip/InfoTip.tsx';
import { ProgressBar, type ProgressTone } from '../ProgressBar/ProgressBar.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { Sparkline, type SparklineTone } from '../Sparkline/Sparkline.tsx';
import { useClipped } from '../useClipped.ts';
import styles from './SummaryRow.module.css';

export interface SummaryColumn {
  id: string;
  /** What the value is ("Owner", "Progress", "Last update"): 12, muted, over the value. One line; a long label fades out at its edge. */
  label: string;
  /** The label's definition, in an info tooltip after it, for a figure whose count is not obvious ("People": who is in it). Every label in the row then has the icon's height, so the values stay level. */
  info?: string;
  /** The value: short text, a person's name, a chip or a date. 15, ink. One line; long text fades out at its edge and is whole in its tooltip (give text, not a node, for that). */
  value: ReactNode;
  /** A thin inline bar under the value, for a share (progress): named, 0 to 100. At most one of `bar` and `trend` per column. */
  bar?: { value: number; label: string; tone?: ProgressTone };
  /** A sparkline under the value, for a trend (at most 96 by 24). */
  trend?: { values: readonly number[]; label: string; tone?: SparklineTone };
}

export interface SummaryRowProps {
  /** Up to six columns; any further ones are not drawn. */
  columns: readonly SummaryColumn[];
  /** Names the group for a screen reader: "Goal summary". */
  'aria-label': string;
  /**
   * For a summary row that stands in a dashboard row (a row token high, rule 3.3): the card is as tall as the row, the columns sit in its
   * middle, and on a phone (below 600) the columns are one row that swipes sideways, a label-over-value column to a stop, so nothing hides in an inner scroll. Leave it out on a detail page, where the row is its content's height.
   */
  fixed?: boolean;
  className?: string;
}

/**
 * A column's value. Below 600 px it is one row of exactly two lines and wraps in it; only when the text runs past line two does it say so
 * (`data-clipped`), and only then is line two's end faded.
 */
function Value({ value }: { value: ReactNode }): ReactElement {
  const box = useRef<HTMLElement | null>(null);
  const clipped = useClipped(box, value, 'y');
  return (
    <dd ref={box} className={styles.value} {...(clipped ? { 'data-clipped': '' } : {})} {...(typeof value === 'string' ? { title: value } : {})}>
      <span>{value}</span>
    </dd>
  );
}

/** At most this many columns (ui-standards 4, Summary row). */
export const SUMMARY_ROW_MAX = 6;

/**
 * One row of label-over-value columns at the top of a detail page: a goal's owner, period, progress, status and last update. A column may
 * hold an inline bar or a sparkline under its value. It sits on the card surface, so it looks like every other card.
 *
 * Usage: `<SummaryRow aria-label="Goal summary" columns={[{ id: 'owner', label: 'Owner', value: 'Tech Manager A' }, { id: 'progress', label: 'Progress', value: '64%', bar: { value: 64, label: 'Progress' } }]} />`
 */
export function SummaryRow({ columns, 'aria-label': label, fixed = false, className }: SummaryRowProps): ReactElement {
  const shown = columns.slice(0, SUMMARY_ROW_MAX);
  const list = (
    <dl className={styles.list} data-count={shown.length} {...(shown.some((column) => column.info !== undefined) ? { 'data-info': '' } : {})}>
      {shown.map((column) => (
        <div key={column.id} className={styles.column}>
          <dt className={styles.label}>
            {column.label}
            {column.info === undefined ? null : <InfoTip label={`About ${column.label}`} className={cx(styles.info)}>{column.info}</InfoTip>}
          </dt>
          <Value value={column.value} />
          {column.bar ? (
            <dd className={styles.visual}>
              <ProgressBar label={column.bar.label} value={column.bar.value} hideLabel hideValue size="sm" tone={column.bar.tone ?? 'accent'} />
            </dd>
          ) : column.trend ? (
            <dd className={cx(styles.visual, styles.spark)}>
              <Sparkline values={column.trend.values} label={column.trend.label} {...(column.trend.tone === undefined ? {} : { tone: column.trend.tone })} />
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
  return (
    <Card {...(fixed ? { fixed: true } : {})} {...(className === undefined ? {} : { className })}>
      <div role="group" aria-label={label} data-component="summary-row" className={styles.root}>
        {/* in a fixed card the columns scroll sideways on a phone; the region is a tab stop only while they overflow */}
        {fixed ? <ScrollArea axis="x" aria-label={label} className={cx(styles.area)}>{list}</ScrollArea> : list}
      </div>
    </Card>
  );
}
