// My team's route facts: the page's query strings and where each thing opens. Everything the eager route files (./area.ts,
// ./queries.ts, ./skeleton.tsx, ./columns.ts) need, and nothing else: no copy, no helpers, no other area.

import type { WsTeamAttentionKind } from '@pms/contracts/api';

/** A calendar quarter, `2026-Q4`: the same shape the server reads. */
const QUARTER = /^\d{4}-Q[1-4]$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The people the table shows: everyone (the address has no `show`), only those who report directly, or those who need a look. */
export type TeamShow = 'direct' | 'attention';

/**
 * The dashboard's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). Absent `period` means the
 * quarter that holds today, which only the server's clock knows: the picker leaves the current quarter out of the address.
 */
export interface TeamSearch {
  period?: string | undefined;
  show?: TeamShow | undefined;
  /** The person whose summary is open in the drawer. */
  person?: string | undefined;
}

export function teamSearch(search: Record<string, unknown>): TeamSearch {
  return {
    period: typeof search.period === 'string' && QUARTER.test(search.period) ? search.period : undefined,
    show: search.show === 'direct' || search.show === 'attention' ? search.show : undefined,
    person: typeof search.person === 'string' && ID.test(search.person) ? search.person : undefined,
  };
}

/** A person's page query string: the quarter. */
export interface PersonSearch {
  period?: string | undefined;
}

export function personSearch(search: Record<string, unknown>): PersonSearch {
  return { period: typeof search.period === 'string' && QUARTER.test(search.period) ? search.period : undefined };
}

/** The address of My team with `search`, keeping what is set; the current quarter and "everyone" are no part of it. */
export function teamHref(search: TeamSearch): string {
  const parts: string[] = [];
  if (search.period !== undefined) parts.push(`period=${search.period}`);
  if (search.show !== undefined) parts.push(`show=${search.show}`);
  if (search.person !== undefined) parts.push(`person=${search.person}`);
  return parts.length === 0 ? '/team' : `/team?${parts.join('&')}`;
}

/** The address of one person's page at a quarter. */
export const personHref = (id: string, period?: string | undefined): string => (period === undefined ? `/team/${id}` : `/team/${id}?period=${period}`);

/** One row of the attention list: a person and one kind of thing that needs a look on them. */
export interface AttentionRow {
  readonly key: string;
  readonly kind: WsTeamAttentionKind;
  readonly href: string;
  /** Who: the person's name, said once. */
  readonly title: string;
  /** What: "2 goals not updated". */
  readonly meta: string;
  /** `overdue` for what is past its date: it colours the row's glyph red; the words give the rest. */
  readonly urgency: 'overdue' | null;
}
