import type { AnyRouter } from '@tanstack/react-router';
import type { Area } from './area.ts';

/** The wait for an idle moment where the browser has no `requestIdleCallback`. */
export const IDLE_FALLBACK_MS = 1000;

/**
 * After the first page has rendered and the browser is idle, download the chunks of the areas this person can
 * use (11 §11.4 rule 7). Code only: no loader runs, so no API read is spent (08 §15.4). A chunk that fails
 * here is loaded again by its route when opened. `ids` may be a function, for areas known only once the first
 * page has loaded them, such as the session's. Returns a function that cancels what hasn't run yet.
 */
export function prefetchAreas(
  router: AnyRouter,
  areas: readonly Area[],
  ids: readonly string[] | (() => readonly string[]),
): () => void {
  let cancel = () => {};
  const run = () => {
    const wanted = typeof ids === 'function' ? ids() : ids; // a function is asked when it runs, once a page is up
    for (const area of areas) if (wanted.includes(area.id)) area.prefetch().catch(() => {});
  };
  const schedule = () => {
    if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(run);
      cancel = () => cancelIdleCallback(handle);
    } else {
      const handle = setTimeout(run, IDLE_FALLBACK_MS);
      cancel = () => clearTimeout(handle);
    }
  };
  if (router.state.resolvedLocation) {
    schedule(); // the first page is already up
  } else {
    const unsubscribe = router.subscribe('onRendered', () => {
      unsubscribe();
      schedule();
    });
    cancel = unsubscribe;
  }
  return () => cancel();
}
