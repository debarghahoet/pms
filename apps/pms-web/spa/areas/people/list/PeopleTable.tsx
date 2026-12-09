import type { DataTableColumn, MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { ListFailed } from '../components/ListFailed.tsx';
import { PeoplePager } from '../components/Pager.tsx';
import { TableCard } from '../components/TableCard.tsx';
import { PAGE_SIZE } from '../queries.ts';
import type { PeopleList } from './usePeopleList.ts';

export interface PeopleTableProps<T> {
  heading: string;
  caption: string;
  columns: readonly DataTableColumn<T>[];
  list: PeopleList<T>;
  rowKey: (row: T) => string;
  rowHref: (row: T) => string;
  /** The page, from 1. */
  page: number;
  onPage: (page: number) => void;
  /** An `EmptyList`: what the table says when it has no rows. */
  empty: ReactNode;
  density?: 'compact' | 'regular' | 'control';
  more?: { label: string; items: readonly MenuAction[] };
}

/** A page of people in a table card, with its states (loading, failed, empty) in the card's own height and its pager in the foot. */
export function PeopleTable<T>({ heading, caption, columns, list, rowKey, rowHref, page, onPage, empty, density, more }: PeopleTableProps<T>): ReactNode {
  return (
    <TableCard
      heading={heading}
      caption={caption}
      columns={columns}
      rows={list.rows}
      rowKey={rowKey}
      rowHref={rowHref}
      loading={list.isPending}
      empty={empty}
      failed={list.failed ? <ListFailed onRetry={list.retry} /> : undefined}
      {...(density === undefined ? {} : { density })}
      {...(more === undefined ? {} : { more })}
      footer={<PeoplePager page={page} pageSize={PAGE_SIZE} total={list.total} settled={list.settled} onPage={onPage} />}
    />
  );
}
