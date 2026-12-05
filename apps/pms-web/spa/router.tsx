// The SPA's router (08 §2.6; 14 §1: AG-00 owns this file). Routes are declared in code, one area at a time, and
// each area's pages are one lazy chunk (D80). The timing options are 11 §11.4's, set once for every route.
import type { QueryClient } from '@tanstack/react-query';
import { createRoute, createRouter, redirect, type RouterHistory } from '@tanstack/react-router';
import type { ApiClient, SystemStore } from './apiClient.ts';
import { checkinsArea } from './areas/checkins/area.ts';
import { meArea } from './areas/me/area.ts';
import { signInArea } from './areas/sign-in/area.ts';
import { tasksArea } from './areas/tasks/area.ts';
import { NotFoundPage, RouteErrorPage } from './routing/outcomes.tsx';
import { followRouteChanges } from './routing/routeChange.ts';
import { notFoundRoute, publicLayout, rootRoute, signedInLayout } from './routing/shell.tsx';

/** Every signed-in area, for RoleNav's prefetch (11 §11.4 rule 7). A lane adds its own here, and its routes below. */
export const AREAS = [tasksArea, meArea] as const;

/**
 * Areas no navigation item leads to, reached from tasks, records and email links instead (09 §3.2): their chunks are
 * prefetched for everyone signed in. Their routes take ids, so they aren't in AREAS, whose pages router.test opens.
 */
export const LINKED_AREAS = [checkinsArea] as const;

/** `/` is My tasks, the home for every role (09 §3.2). It replaces, so Back never lands on the redirect. */
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/tasks', replace: true });
  },
});

/**
 * Public pages need no session; every other path is under the signed-in layout, whose `beforeLoad` is the session
 * bootstrap. Its splat route is "Page not found", so an unknown path is never told apart from a real one (UX-16).
 */
const routeTree = rootRoute.addChildren([
  homeRoute,
  publicLayout.addChildren([...signInArea.routes]),
  signedInLayout.addChildren([...tasksArea.routes, ...meArea.routes, ...checkinsArea.routes, notFoundRoute]),
]);

/** 11 §11.4's timing and loading rules, set once for every route. */
export const ROUTER_OPTIONS = {
  defaultPendingMs: 300, // UX-29: the old page stays up to 300 ms, then the route's skeleton (library default 1000)
  defaultPendingMinMs: 200, // once shown, the skeleton stays long enough not to flash (library default 500)
  defaultPreload: false, // no loader on hover, focus or viewport: a read spends quota and may be audited
  scrollRestoration: false, // it keeps positions in sessionStorage (AZ-51); each swap still scrolls to the top
  defaultErrorComponent: RouteErrorPage,
  defaultNotFoundComponent: NotFoundPage, // a loader's `notFound()`, in the route's place inside the shell (UX-16)
} as const;

export interface AppRouterOptions {
  queryClient: QueryClient;
  api: ApiClient;
  system: SystemStore;
  /** Tests pass a memory history; the app uses the browser's. */
  history?: RouterHistory;
}

export function createAppRouter({ queryClient, api, system, history }: AppRouterOptions) {
  const router = createRouter({
    routeTree,
    context: { queryClient, api, system },
    ...(history ? { history } : {}),
    ...ROUTER_OPTIONS,
  });
  followRouteChanges(router);
  return router;
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
  interface StaticDataRouteOption {
    /** The page's name, for its title "[Page] · PMS" and the route-change announcement (11 §15.2). */
    title?: string;
    /** The name of a page that depends on its query string, from the route's validated search: `/no-access`'s outcome. */
    titleFromSearch?: (search: never) => string;
  }
}
