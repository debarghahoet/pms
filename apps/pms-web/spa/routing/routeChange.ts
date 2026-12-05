import { announce } from '@pms/ui';
import type { AnyRouter } from '@tanstack/react-router';
import { documentTitle, pageTitle } from './titles.ts';

/**
 * After every render, the title names the page. After an SPA navigation to another path, focus moves to the
 * page's `<h1>` (11 §15.2) and the page's name is announced through LiveAnnouncer (CMP-19): the heading's own text,
 * so what is said is what shows, even when the shell shows maintenance in the route's place. The first page of a
 * visit moves nothing, so the skip link stays the first stop; nor does a change to the query string or the hash,
 * where filters live (09 §3.2).
 */
export function followRouteChanges(router: AnyRouter): () => void {
  return router.subscribe('onRendered', (event) => {
    const title = pageTitle(router);
    document.title = documentTitle(title);
    if (!event.fromLocation || !event.pathChanged) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true }); // the router has already scrolled to the top
    }
    const name = heading?.textContent?.trim() || title;
    if (name) announce(name);
  });
}
