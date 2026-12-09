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

/** `?v=2`: an earlier version (09 §3.2). Every key is set, so a refused value never reaches the page (router.test). */
export function versionSearch(search: Record<string, unknown>): { v?: number | undefined } {
  const v = typeof search.v === 'string' ? Number(search.v) : search.v;
  return { v: typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9999 ? v : undefined };
}
