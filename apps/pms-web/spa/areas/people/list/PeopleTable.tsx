import { announce, type DataTableColumn, type MenuAction } from '@pms/ui';
import { type ReactNode, useEffect } from 'react';
import { ListFailed } from '../components/ListFailed.tsx';
import { PeoplePager } from '../components/Pager.tsx';
import { TableCard } from '../components/TableCard.tsx';
import { PEOPLE } from '../copy.ts';
import { PAGE_SIZE } from '../queries.ts';
import type { PeopleList } from './usePeopleList.ts';

export interface PeopleTableProps<T> {
  heading: string;
  /** The table's definition, for the card's info tooltip. */
  info: string;
  caption: string;
  columns: readonly DataTableColumn<T>[];
  list: PeopleList<T>;
  rowKey: (row: T) => string;
  rowHref: (row: T) => string;
  /** The page, from 1. */
  page: number;
  onPage: (page: number) => void;
  /** What the card says with no rows: from `emptyCardOf`. */
  empty: { message: string; action?: { label: string; onPress: () => void } | undefined };
  more?: { label: string; items: readonly MenuAction[] };
  /** compact (32) by default; the admin roster is regular (44). */
  density?: 'regular' | 'compact';
}

/** A page of people in a table card, with its states (loading, failed, empty) in the card's own height and its pager in the foot. */
export function PeopleTable<T>({ heading, info, caption, columns, list, rowKey, rowHref, page, onPage, empty, more, density }: PeopleTableProps<T>): ReactNode {
  // an empty list says so through the announcer: the card's own line is not live
  const none = list.total === 0 && list.settled;
  useEffect(() => {
    if (none) announce(PEOPLE.pager.none);
  }, [none]);
  return (
    <TableCard
      heading={heading}
      info={info}
      caption={caption}
      columns={columns}
      rows={list.rows}
      rowKey={rowKey}
      rowHref={rowHref}
      loading={list.isPending}
      empty={list.total === 0 && list.settled ? empty : undefined}
      failed={list.failed ? <ListFailed onRetry={list.retry} /> : undefined}
      {...(more === undefined ? {} : { more })}
      {...(density === undefined ? {} : { density })}
      footer={<PeoplePager page={page} pageSize={PAGE_SIZE} total={list.total} onPage={onPage} />}
    />
  );
}
