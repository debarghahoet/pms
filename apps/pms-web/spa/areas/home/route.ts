// Home's route facts: the period's key, the page's query string and the one type its rows share. Everything the eager
// route files (./area.ts, ./queries.ts, ./skeleton.tsx) need, and nothing else: no copy, no helpers, no other area.
import type { WsHomeAttention } from '@pms/contracts/api';

/** A calendar quarter, `2026-Q4`: the same shape the server reads. */
const QUARTER = /^\d{4}-Q[1-4]$/;

/**
 * The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). Absent means the quarter
 * that holds today, which only the server's clock knows: the picker leaves the current quarter out of the address.
 */
export interface HomeSearch {
  period?: string | undefined;
  /** The record a draft check-in is written in: opens its drawer over Home. Not a loader dependency. */
  write?: string | undefined;
}

export function homeSearch(search: Record<string, unknown>): HomeSearch {
  return {
    period: typeof search.period === 'string' && QUARTER.test(search.period) ? search.period : undefined,
    write: typeof search.write === 'string' && search.write !== '' ? search.write : undefined,
  };
}

/** The address of Home at a quarter; the current quarter is the address with no `period`. */
export const homeHref = (period: string | undefined): string => (period === undefined ? '/home' : `/home?period=${period}`);

/** One row of the attention list: a dashboard item or a check-in task, in the one shape the list draws. */
export interface AttentionRow {
  readonly key: string;
  readonly kind: WsHomeAttention['kind'] | 'checkin';
  readonly href: string;
  /** What to do, said once: "Give feedback on Tech Engineer 07". */
  readonly title: string;
  /** The line under it: the kind and the date, said once, "Feedback · Due Sat 12 Dec". */
  readonly meta: string;
  /** `overdue` past its date; `soon` within two days; null otherwise. It colours the row's glyph (red, amber); the words give the date. */
  readonly urgency: 'overdue' | 'soon' | null;
}
