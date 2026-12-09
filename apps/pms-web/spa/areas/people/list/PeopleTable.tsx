import { DataTable, type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { ListBox } from '../components/frames.tsx';
import { ListFailed } from '../components/ListFailed.tsx';
import { Pager } from '../components/Pager.tsx';
import { PAGE_SIZE } from '../queries.ts';
import type { PeopleList } from './usePeopleList.ts';

export interface PeopleTableProps<T> {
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
  density?: 'regular' | 'control';
}

/** A page of people in a table, in its reserved box, with its states (loading, failed, empty) and its pager. */
export function PeopleTable<T>({ caption, columns, list, rowKey, rowHref, page, onPage, empty, density }: PeopleTableProps<T>): ReactNode {
  return (
    <>
      <ListBox>
        {list.failed ? (
          <ListFailed onRetry={list.retry} />
        ) : (
          <DataTable caption={caption} columns={columns} rows={list.rows} rowKey={rowKey} rowHref={rowHref} loading={list.isPending} empty={empty} {...(density === undefined ? {} : { density })} />
        )}
      </ListBox>
      <Pager page={page} pageSize={PAGE_SIZE} total={list.total} settled={list.settled} onPage={onPage} />
    </>
  );
}
