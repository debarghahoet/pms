// The check-ins' route facts: what an address may hold and why the editor won't open. Plain functions, no React and no
// copy; everything the routes' loaders (./area.ts) need, and nothing else.
import { ApiErrorCode, Id } from '@pms/contracts/api';
import { notFound } from '@tanstack/react-router';
import { ApiError } from '../../apiClient.ts';

/** Every id in a URL is an opaque UUID (09 §3.2): anything else is a bad link, "Page not found" (UX-16). */
export function idOrNotFound(value: string): string {
  if (!Id.safeParse(value).success) throw notFound();
  return value;
}

/**
 * Why the editor won't open (09 SCR-04 "Waived"; 09 §9.5 "Window closed"; view-only: an admin viewing as the person
 * can't start a check-in, which writes). AG-06's API-012 answers `not_startable` for every assignment that isn't
 * pending, a waived one included, so "waived" waits for a guard of its own.
 */
export type EditorClosed = 'waived' | 'window' | 'other' | 'viewOnly';

export function closedBy(error: unknown): Exclude<EditorClosed, 'viewOnly'> | null {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return null;
  if (error.code === ApiErrorCode.enum.WINDOW_CLOSED) return 'window';
  if (error.code !== ApiErrorCode.enum.CONFLICT_STATE) return null;
  const guard = (error.details as { guard?: unknown } | null)?.guard;
  return guard === 'waived' ? 'waived' : 'other';
}

/** A search key that holds an id: a non-empty string, else undefined. */
const keyOf = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/**
 * The record page's query string (09 §3.2): `?v=2` is an earlier version (API-020); `?amend=<record id>` opens the amend drawer over
 * the record. (`?write=` is on Tasks and Home, where a draft is written; a draft's own address goes there.) Every key is set, so a refused
 * value never reaches the page (router.test).
 */
export function versionSearch(search: Record<string, unknown>): { v?: number | undefined; amend?: string | undefined } {
  const v = typeof search.v === 'string' ? Number(search.v) : search.v;
  return { v: typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9999 ? v : undefined, amend: keyOf(search.amend) };
}

/** The pages a draft may open over, with the query string they were listed under (a filter, a period): nothing else is followed. */
const OVER = /^\/(tasks|home)(\?[A-Za-z0-9=&_-]*)?$/;

/**
 * The old start address's query string: `?over=/home?period=month` names the page the person started from (Home's attention list, or My
 * tasks under a filter), so the draft opens over that page, as it was, and not over My tasks without its filter, the default.
 */
export function startSearch(search: Record<string, unknown>): { over?: string | undefined } {
  return { over: typeof search.over === 'string' && OVER.test(search.over) ? search.over : undefined };
}

/** The address of the page a draft opens over: where the start came from (or My tasks), with `write=` the draft's record. */
export function writeAddress(over: string | undefined, recordId: string): string {
  const page = over ?? '/tasks';
  return `${page}${page.includes('?') ? '&' : '?'}write=${recordId}`;
}
