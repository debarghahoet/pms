// The outcomes a route can end in (09 §3.10, §4.1, §9.5): their words, and the one function that maps an error to
// its outcome, for both the page (./outcomes.tsx) and its title (./titles.ts).
import { ApiError } from '../apiClient.ts';

export type RouteOutcome = 'not-found' | 'paused' | 'maintenance' | 'unreachable';

/** Titles and sentences from 09; "unreachable"'s sentence is a proposal (09 §9.5 has the title only). */
export const ROUTE_OUTCOMES = {
  'not-found': { title: 'Page not found', body: 'It may have moved, or you may not have access.' },
  paused: {
    title: 'The PMS is paused until 05:30 IST',
    body: 'It reached its daily usage limit. Nothing you saved is lost. Try again after 05:30 IST.',
  },
  maintenance: { title: 'The PMS is temporarily unavailable', body: 'Try again later.' },
  unreachable: { title: "We can't reach the PMS right now", body: "The page couldn't load. Nothing you saved is lost." },
} as const satisfies Record<RouteOutcome, { title: string; body: string }>;

export const NOT_FOUND_TITLE = ROUTE_OUTCOMES['not-found'].title;

/**
 * What a failed route shows. A page the person can't use at all is "Page not found", like a bad link (UX-16), so a
 * 403 never says the record exists. A pause and maintenance are 09's pages. Anything else, a chunk that didn't
 * download included, is "We can't reach the PMS right now": never a raw error or code (09 §9.5).
 */
export function routeOutcome(error: unknown): RouteOutcome {
  if (error instanceof ApiError) {
    if (error.kind === 'paused') return 'paused';
    if (error.kind === 'maintenance') return 'maintenance';
    if (error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN')) return 'not-found';
  }
  return 'unreachable';
}
