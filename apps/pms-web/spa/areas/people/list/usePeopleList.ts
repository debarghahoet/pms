import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { PeopleSearch } from '../model.ts';
import { PAGE_SIZE } from '../queries.ts';

export interface PeopleList<T> {
  rows: readonly T[];
  total: number;
  /** Nothing has been read yet for these filters, and nothing is on screen from before: show the table's skeleton. */
  isPending: boolean;
  /** The read failed and there is nothing on screen from before to keep. */
  failed: boolean;
  /** The read succeeded, and what is on screen is its answer to these filters: not the previous filters' rows, kept while the new ones load. */
  settled: boolean;
  retry: () => void;
}

/**
 * A page of a list: its rows and total from the read, and the page the address names. A page past the end of the list
 * (people left since, or an old bookmark) steps back to the last page that has rows, rather than saying there is nobody.
 */
export function usePeopleList<T>(read: UseQueryResult<{ items: readonly T[]; total: number }>, page: number, setSearch: (patch: Partial<PeopleSearch>) => void): PeopleList<T> {
  const latest = useRef(setSearch); // new on each render: the effect calls the latest, and is not restarted by it
  latest.current = setSearch;
  const total = read.isPlaceholderData ? undefined : read.data?.total;
  useEffect(() => {
    if (total === undefined || page <= 1) return;
    const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > last) latest.current({ page: last <= 1 ? undefined : last });
  }, [total, page]);
  return {
    rows: read.data?.items ?? [],
    total: read.data?.total ?? 0,
    isPending: read.isPending,
    failed: read.isError && read.data === undefined,
    settled: read.isSuccess && !read.isPlaceholderData,
    retry: () => void read.refetch(),
  };
}
