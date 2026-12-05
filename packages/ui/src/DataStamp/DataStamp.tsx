import { Fragment, type ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './DataStamp.module.css';

export interface StampPart {
  /** What the time is of, for example "HR-system sync", "last KPI import" or "loaded" (UX-31). */
  label: string;
  /** Machine-readable, for `<time dateTime>`: an ISO date-time with its offset. */
  dateTime: string;
  /** Written out by the shared formatters, with "IST" (09 §9.4), for example "Wed 24 Feb 02:10 IST". */
  text: string;
}

export interface DataStampProps {
  parts: readonly StampPart[];
  /** "Data as of:" for reports (UX-31); a summary's build time (RT-09) brings its own wording. */
  lead?: string;
  /** The last sync failed: what the figures are from instead (09 SCR-16, "Showing results from Wed 3 Feb"). */
  stale?: string;
  className?: string;
}

/** CMP-29. One line saying how fresh the figures are; it renders with the page's data (LS-1). */
export function DataStamp({ parts, lead = 'Data as of:', stale, className }: DataStampProps): ReactElement {
  return (
    <p className={cx(styles.root, className)} data-component="data-stamp" data-stale={stale ? true : undefined}>
      {lead}{' '}
      {parts.map(({ label, dateTime, text }, i) => (
        <Fragment key={label}>
          {i > 0 ? ' · ' : null}
          {label} <time className={styles.time} dateTime={dateTime}>{text}</time>
        </Fragment>
      ))}
      {stale ? ` · ${stale}` : null}
    </p>
  );
}
