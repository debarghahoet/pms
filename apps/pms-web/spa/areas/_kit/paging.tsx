// Paging for a list that can be as long as the data: ten rows (or cards) to a page, and the kit's Pager under it, so a page never
// grows with the number of rows. The page returns to the first when the list changes (a filter, another view). Small and pure.
import { Pager } from '@pms/ui';
import { type ReactNode, useEffect, useState } from 'react';
import styles from './paging.module.css';

export interface PagerWords {
  range: (from: number, to: number, total: number) => string;
  previous: string;
  next: string;
  first: string;
  last: string;
}

/** The words of every pager in the app's workspace screens: "1–10 of 37", then the two buttons. */
export const PAGER_WORDS: PagerWords = {
  range: (from, to, total) => `${from}–${to} of ${total}`,
  previous: 'Previous page',
  next: 'Next page',
  first: 'This is the first page',
  last: 'This is the last page',
};

export interface Paged<T> {
  /** The rows of this page. */
  readonly rows: readonly T[];
  /** The foot: nothing for a list that fits one page, so a short list has no pager. */
  readonly foot: ReactNode;
  /** The bare pager, for a card's own footer; null for a list that fits one page. */
  readonly pager: ReactNode;
}

/** `rows` in pages of `size`. `key` names the list (its filters): a new key starts again at the first page. */
export function usePaged<T>(rows: readonly T[], size: number, key: string, words: PagerWords = PAGER_WORDS): Paged<T> {
  const [start, setStart] = useState(0);
  useEffect(() => setStart(0), [key]);
  const last = Math.max(0, Math.floor((rows.length - 1) / size) * size);
  const from = Math.min(start, last);
  const pager = rows.length <= size ? null : <Pager start={from} pageSize={size} total={rows.length} onChange={setStart} labels={words} />;
  return { rows: rows.slice(from, from + size), foot: pager === null ? null : <div className={styles.foot}>{pager}</div>, pager };
}
