import { announce } from '@pms/ui';
import type { AnyRouter } from '@tanstack/react-router';
import { NOT_FOUND_TITLE, ROUTE_ERROR_TITLE } from './outcomes.tsx';

/** Every document title reads "[Page] · PMS" (09 §10.2, WCAG 2.4.2). */
export const TITLE_SUFFIX = ' · PMS';

/** The page's name: the deepest route's `staticData.title`, or the outcome the route ended in. */
export function pageTitle(router: AnyRouter): string | undefined {
  const { matches } = router.state;
  if (matches.some((match) => match.status === 'error')) return ROUTE_ERROR_TITLE;
  if (matches.some((match) => match.status === 'notFound' || match._notFound)) return NOT_FOUND_TITLE;
  return matches.findLast((match) => match.staticData.title)?.staticData.title;
}

/**
 * After every render, the title names the page. After an SPA navigation to another path, focus moves to the
 * page's `<h1>` (11 §15.2) and the page's name is announced through LiveAnnouncer (CMP-19). The first page of
 * a visit moves nothing, so the skip link stays the first stop; nor does a change to the query string or the
 * hash, where filters live (09 §3.2).
 */
export function followRouteChanges(router: AnyRouter): () => void {
  return router.subscribe('onRendered', (event) => {
    const title = pageTitle(router);
    document.title = title ? `${title}${TITLE_SUFFIX}` : 'PMS';
    if (!event.fromLocation || !event.pathChanged) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true }); // the router has already scrolled to the top
    }
    if (title) announce(title);
  });
}
