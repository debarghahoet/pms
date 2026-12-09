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

/** Names that say the same thing: the sidebar's short label and the page's heading. */
const SAME_NAME: Readonly<Record<string, string>> = { '1:1s': 'one-on-ones' };
const plain = (name: string): string => {
  const lower = name.trim().toLowerCase();
  return SAME_NAME[lower] ?? lower;
};

/**
 * The top bar names the section only when that adds something: on a detail page, or on a tab that is its own item
 * (Calibration, over Reviews). When it is the page's own heading, it would show the same word twice.
 */
export function sectionToShow(section: string | undefined, title: string | undefined): string | undefined {
  if (section === undefined || title === undefined) return section;
  return plain(section) === plain(title) ? undefined : section;
}
