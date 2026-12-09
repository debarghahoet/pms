import { announce, Button } from '@pms/ui';
import { type ReactNode, useEffect, useId } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './pager.module.css';

export interface PagerProps {
  page: number;
  pageSize: number;
  total: number;
  /** The list has been read, for these filters, without a failure: nothing is on the way, so "no people" is true and can be said. */
  settled: boolean;
  onPage: (page: number) => void;
}

/**
 * The range shown and the two buttons that move it. The range is a polite status, so a screen reader hears where the
 * person is after a search or a page; a list that came back empty is said through the announcer, as the empty state it
 * shows is not live. A control high even with one page, so the table's end never moves.
 */
export function Pager({ page, pageSize, total, settled, onPage }: PagerProps): ReactNode {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const last = Math.max(1, Math.ceil(total / pageSize));
  const rangeId = useId();
  const empty = total === 0 && settled;
  useEffect(() => {
    if (empty) announce(PEOPLE.pager.none);
  }, [empty]);
  return (
    <div className={styles.pager}>
      {/* the range is also why a button is off: on the first page, there is no earlier one */}
      <span id={rangeId} role="status">
        {total > 0 ? PEOPLE.pager.shown(from, to, total) : ''}
      </span>
      {total === 0 ? null : (
        <nav className={styles.buttons} aria-label={PEOPLE.pager.label}>
          <Button size="sm" {...(page <= 1 ? { disabledReasonId: rangeId } : {})} onPress={() => onPage(page - 1)}>
            {PEOPLE.pager.previous}
          </Button>
          <Button size="sm" {...(page >= last ? { disabledReasonId: rangeId } : {})} onPress={() => onPage(page + 1)}>
            {PEOPLE.pager.next}
          </Button>
        </nav>
      )}
    </div>
  );
}
