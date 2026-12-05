import { createElement, use, type ComponentType, type ReactNode } from 'react';

/** A page component whose code is in its area's chunk, loaded by `preload()` before the route renders. */
export interface LazyPage {
  (props: object): ReactNode;
  preload: () => Promise<void>;
}

/**
 * One lazy page from an area's chunk (08 §2.6, D80). The router awaits `preload()` while the old page stays up
 * (11 §11.4 rule 4), so the page renders with its code already there.
 *
 * TanStack Router's `lazyRouteComponent` is not used: when a chunk is missing it writes a key to
 * `sessionStorage` and reloads the tab, and nothing may go to browser storage (AZ-51, D84). Here a failed load
 * is the route's error, and the next attempt imports again.
 */
export function lazyPage<K extends string, M extends Record<K, ComponentType>>(
  load: () => Promise<M>,
  name: K,
): LazyPage {
  let Page: ComponentType | undefined;
  let loading: Promise<void> | undefined;
  const preload = (): Promise<void> => {
    if (Page) return Promise.resolve();
    loading ??= load().then(
      (module) => {
        Page = module[name];
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    );
    return loading;
  };
  function LazyPage(props: object) {
    if (!Page) use(preload()); // only outside the router, which preloads first
    return Page ? createElement(Page, props) : null;
  }
  return Object.assign(LazyPage, { preload });
}
