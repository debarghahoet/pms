import { type ReactElement, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Pager.module.css';

export interface PagerProps {
  /** The first row's place on this page, from 0. */
  start: number;
  /** Rows to a page. */
  pageSize: number;
  /** All the rows. */
  total: number;
  /** Goes to the page whose first row is `start`. */
  onChange: (start: number) => void;
  /** The words: how the range reads, and the two buttons' names. English by default. */
  labels?: { range: (from: number, to: number, total: number) => string; previous: string; next: string; first: string; last: string };
  className?: string;
}

const LABELS = { range: (from: number, to: number, total: number): string => `${from}–${to} of ${total}`, previous: 'Previous page', next: 'Next page', first: 'This is the first page', last: 'This is the last page' };

/**
 * The foot of a paged table: "1–10 of 37", then previous and next. The range is a polite status, so a press says where it landed.
 * Rows never move: the buttons keep their boxes at either end and are disabled with their reason in their name.
 */
export function Pager({ start, pageSize, total, onChange, labels = LABELS, className }: PagerProps): ReactElement {
  const to = Math.min(total, start + pageSize);
  const firstId = useId();
  const lastId = useId();
  return (
    <div className={cx(styles.root, className)} data-component="pager">
      <span className={styles.range} role="status" aria-live="polite">
        {total === 0 ? labels.range(0, 0, 0) : labels.range(start + 1, to, total)}
      </span>
      <VisuallyHidden elementType="span" id={firstId}>{labels.first}</VisuallyHidden>
      <VisuallyHidden elementType="span" id={lastId}>{labels.last}</VisuallyHidden>
      <span className={styles.buttons}>
        <Button variant="secondary" size="sm" shape="icon" aria-label={labels.previous} onPress={() => onChange(Math.max(0, start - pageSize))} {...(start === 0 ? { disabledReasonId: firstId } : {})}>
          <Icon name="chevron" direction="left" />
        </Button>
        <Button variant="secondary" size="sm" shape="icon" aria-label={labels.next} onPress={() => onChange(start + pageSize)} {...(to >= total ? { disabledReasonId: lastId } : {})}>
          <Icon name="chevron" direction="right" />
        </Button>
      </span>
    </div>
  );
}
