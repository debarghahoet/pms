import { announce, Pager } from '@pms/ui';
import { type ReactNode, useEffect } from 'react';
import { PEOPLE } from '../copy.ts';

export interface PeoplePagerProps {
  /** The page, from 1. */
  page: number;
  pageSize: number;
  total: number;
  /** The list has been read, for these filters, without a failure: nothing is on the way, so "no people" is true and can be said. */
  settled: boolean;
  onPage: (page: number) => void;
}

const LABELS = {
  range: (from: number, to: number, total: number): string => (total === 0 ? '' : PEOPLE.pager.shown(from, to, total)),
  previous: PEOPLE.pager.previous,
  next: PEOPLE.pager.next,
  first: PEOPLE.pager.first,
  last: PEOPLE.pager.last,
};

/**
 * The card's foot: the kit's pager, whose range is a polite status, so a screen reader hears where the person is after a search
 * or a page. A list that came back empty is said through the announcer, as the empty state it shows is not live. The foot is
 * there with one page or none, so the card never changes height.
 */
export function PeoplePager({ page, pageSize, total, settled, onPage }: PeoplePagerProps): ReactNode {
  const empty = total === 0 && settled;
  useEffect(() => {
    if (empty) announce(PEOPLE.pager.none);
  }, [empty]);
  return <Pager start={(page - 1) * pageSize} pageSize={pageSize} total={total} labels={LABELS} onChange={(start) => onPage(Math.floor(start / pageSize) + 1)} />;
}
