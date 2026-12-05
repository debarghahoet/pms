import type { AnyRouter } from '@tanstack/react-router';
import { NOT_FOUND_TITLE, ROUTE_OUTCOMES, routeOutcome } from './routeOutcomes.ts';

/** Every document title reads "[Page] · PMS" (09 §10.2, WCAG 2.4.2). */
export const TITLE_SUFFIX = ' · PMS';

export function documentTitle(page: string | undefined): string {
  return page ? `${page}${TITLE_SUFFIX}` : 'PMS';
}

/** The page's name: the outcome the route ended in, or the deepest route's title, from its search if it has to be. */
export function pageTitle(router: AnyRouter): string | undefined {
  const { matches } = router.state;
  const failed = matches.find((match) => match.status === 'error');
  if (failed) return ROUTE_OUTCOMES[routeOutcome(failed.error)].title;
  if (matches.some((match) => match.status === 'notFound' || match._notFound)) return NOT_FOUND_TITLE;
  const named = matches.findLast((match) => match.staticData.title ?? match.staticData.titleFromSearch);
  return named?.staticData.titleFromSearch?.(named.search as never) ?? named?.staticData.title;
}
