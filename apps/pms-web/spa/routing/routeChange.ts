import { announce } from '@pms/ui';
import type { AnyRouter } from '@tanstack/react-router';
import { documentTitle, pageTitle } from './titles.ts';

/** The deepest matched route's own title, for a page that is still loading. */
function routeTitle(router: AnyRouter, pathname: string): string | undefined {
  const [routes] = router.getMatchedRoutes(pathname);
  return routes.findLast((route) => route.options.staticData?.title)?.options.staticData?.title;
}

/** Moves focus to the page's `<h1>` (made focusable if it is not already) and returns it; none, no move. */
export function focusPageHeading(): HTMLElement | null {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return null;
  if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
  heading.focus({ preventScroll: true }); // the router has already scrolled to the top
  return heading;
}

/**
 * Titles, focus and the announcement on route changes (11 §15.2). Every document title reads "[Page] · PMS":
 * - while a new path loads, its route's title, the words its skeleton shows (11 §11.4 rule 3);
 * - once it renders, a page with a PageHeader (CMP-28) names itself, from its data; every other page (SCR-01, the
 *   outcome pages) is named here, after every render, so a change of search that changes the outcome renames it.
 * After an SPA navigation to another path, focus moves to the page's `<h1>` and the page's name is announced through
 * LiveAnnouncer (CMP-19): the heading's own text, so what is said is what shows, even when the shell shows maintenance
 * in the route's place. The first page of a visit moves nothing, so the skip link stays the first stop; nor does a
 * change to the query string or the hash, where filters live (09 §3.2).
 */
export function followRouteChanges(router: AnyRouter): () => void {
  const loading = router.subscribe('onBeforeLoad', (event) => {
    if (!event.pathChanged) return;
    const title = routeTitle(router, event.toLocation.pathname);
    if (title) document.title = documentTitle(title);
  });
  const rendered = router.subscribe('onRendered', (event) => {
    const title = pageTitle(router);
    if (!document.querySelector('main [data-component="page-header"]')) document.title = documentTitle(title);
    if (!event.fromLocation || !event.pathChanged) return;
    const heading = focusPageHeading();
    const name = heading?.textContent?.trim() || title;
    if (name) announce(name);
  });
  return () => {
    loading();
    rendered();
  };
}
