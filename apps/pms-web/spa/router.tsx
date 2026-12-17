// The SPA's router (08 §2.6; 14 §1: AG-00 owns this file). Routes are declared in code, one area at a time, and
// each area's pages are one lazy chunk (D80). The timing options are 11 §11.4's, set once for every route.
import { markStaleOnWrites } from './routing/keptFresh.ts';
import type { QueryClient } from '@tanstack/react-query';
import { createRoute, createRouter, lazyRouteComponent, redirect, type RouterHistory } from '@tanstack/react-router';
import type { ApiClient, SystemStore } from './apiClient.ts';
import { checkinsArea } from './areas/checkins/area.ts';
import { feedbackArea } from './areas/feedback/area.ts';
import { goalsArea } from './areas/goals/area.ts';
import { homeArea } from './areas/home/area.ts';
import { insightsArea } from './areas/insights/area.ts';
import { oneOnOnesArea } from './areas/one-on-ones/area.ts';
import { peopleArea } from './areas/people/area.ts';
import { reviewsArea } from './areas/reviews/area.ts';
import { signInArea } from './areas/sign-in/area.ts';
import { targetsArea } from './areas/targets/area.ts';
import { teamArea } from './areas/team/area.ts';
import { tasksArea } from './areas/tasks/area.ts';
import { NotFoundPage, RouteErrorPage } from './routing/outcomes.tsx';
import { PAGE_TRANSITION } from './routing/pageTransition.tsx';
import { followRouteChanges } from './routing/routeChange.ts';
import { SITE_HOME, notFoundRoute, publicLayout, rootRoute, signedInLayout } from './routing/shell.tsx';

/**
 * Every signed-in area a navigation item leads to, in the navigation's order and under its item's id, for RoleNav's
 * prefetch (11 §11.4 rule 7): the workspace's eight (docs/dev/workspace-ui.md), then Tasks. An area adds its routes
 * in its own area.ts, never here.
 */
export const AREAS = [homeArea, teamArea, goalsArea, targetsArea, oneOnOnesArea, feedbackArea, reviewsArea, insightsArea, peopleArea, tasksArea] as const;

/**
 * Areas no navigation item leads to, reached from tasks, records and links instead (09 §3.2): their chunks are
 * prefetched for everyone signed in. Check-ins' routes take ids.
 */
export const LINKED_AREAS = [checkinsArea] as const;

/** `/` is Home, the workspace's dashboard, for every role. It replaces, so Back never lands on the redirect. */
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: SITE_HOME, replace: true });
  },
});

/**
 * `/me` had a page of its own once, a pointer to Home. The page is gone but old bookmarks and links still open it, so the address goes to
 * Home, replacing the entry so Back never lands on it. It sits under the signed-in layout: a signed-out visit signs in first, then arrives.
 */
const meRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/me',
  beforeLoad: () => {
    throw redirect({ to: SITE_HOME, replace: true });
  },
});

/**
 * The kit's gallery (`/_kit`): every card, KPI strip, bar list and summary row variant on one page, for the design review
 * and the SVG exporter (tools/ui-export). Staging builds only; the production build drops it, and nothing links to it.
 */
const kitRoutes =
  import.meta.env.MODE === 'staging'
    ? [createRoute({ getParentRoute: () => signedInLayout, path: '/_kit', component: lazyRouteComponent(() => import('./areas/_kit/Gallery.tsx'), 'KitGallery') })]
    : [];

/**
 * Public pages need no session; every other path is under the signed-in layout, whose `beforeLoad` is the session
 * bootstrap. Its splat route is "Page not found", so an unknown path is never told apart from a real one (UX-16).
 */
const routeTree = rootRoute.addChildren([
  homeRoute,
  publicLayout.addChildren([...signInArea.routes]),
  signedInLayout.addChildren([
    ...homeArea.routes,
    ...teamArea.routes,
    ...goalsArea.routes,
    ...targetsArea.routes,
    ...oneOnOnesArea.routes,
    ...feedbackArea.routes,
    ...reviewsArea.routes,
    ...insightsArea.routes,
    ...peopleArea.routes,
    ...tasksArea.routes,
    meRoute,
    ...checkinsArea.routes,
    ...kitRoutes,
    notFoundRoute,
  ]),
]);

/** 11 §11.4's timing and loading rules, set once for every route. */
export const ROUTER_OPTIONS = {
  defaultPendingMs: 300, // UX-29: the old page stays up to 300 ms, then the route's skeleton (library default 1000)
  defaultPendingMinMs: 200, // once shown, the skeleton stays long enough not to flash (library default 500)
  defaultPreload: false, // no loader on hover, focus or viewport: a read spends quota and may be audited
  scrollRestoration: false, // it keeps positions in sessionStorage (AZ-51); each swap still scrolls to the top
  // A change of page cross-fades its content, and only that, in the browser's view transition; a change of query string
  // alone doesn't, and a browser without view transitions swaps at once (routing/pageTransition.tsx).
  defaultViewTransition: PAGE_TRANSITION,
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
    context: { queryClient, api: markStaleOnWrites(api, queryClient), system },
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
