// The route tree's frame (08 §2.6, 12 CMP-64): the root, the public layout for SCR-01 and its outcome pages, and the
// signed-in layout, whose session bootstrap resolves before its shell paints (11 §11.4 rule 1).
import { AppShell, Banner, RoleNav, ToastRegion } from '@pms/ui';
import type { QueryClient } from '@tanstack/react-query';
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  useLocation,
  useRouter,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { type ReactNode, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { ApiClient, SystemStore } from '../apiClient.ts';
import { TourHost } from '../shared/tour/TourHost.tsx';
import { isViewingAs } from '../shared/viewAs/session.ts';
// the banner's own file, not the folder's index, which reaches this shell back through the workspace hook
import { viewAsBanner } from '../shared/viewAs/ViewAsBanner.tsx';
import { currentNavItem, navFor, navGroupsFor } from './nav.ts';
import { systemNotice } from './notices.tsx';
import { MaintenancePage, NotFoundPage, RouteErrorPage } from './outcomes.tsx';
import { PageOutlet } from './pageTransition.tsx';
import { PersonMenu } from './personMenu.tsx';
import { NOT_FOUND_TITLE } from './routeOutcomes.ts';
import { bootstrapSession } from './session.ts';
import { useSessionEnd } from './useSessionEnd.ts';
import { HelpMenu, TourItem, ViewingChip } from './shellParts.tsx';
import { pageTitle, sectionToShow } from './titles.ts';

/** What every route's `beforeLoad` and loader receive. Tests pass their own client and store. */
export interface RouterContext {
  queryClient: QueryClient;
  api: ApiClient;
  system: SystemStore;
}

/**
 * Home, the workspace's dashboard, for every role: where "PMS" and the site root go, and where a sign-in that names
 * no return address lands (the Worker's HOME_PATH, apps/pms-web/src/routes/google.ts, says the same).
 */
export const SITE_HOME = '/home';

/**
 * Staging's environment banner, on every staging screen (08 §A4.1a). The flag is Vite's mode, read here at render,
 * so production's build folds the branch to null and its words and marker never ship (guard 5, test 4c). An element,
 * not a component, because BannerStack reads its children's kinds.
 */
function environmentBanner() {
  return import.meta.env.MODE === 'staging' ? (
    <Banner kind="environment" data-staging-only="">
      Staging — synthetic data
    </Banner>
  ) : null;
}

export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  // every unknown path matches the signed-in layout's splat route; this only guards the tree's edges
  notFoundComponent: () => (
    <AppShell variant="minimal" homeHref={SITE_HOME} banners={environmentBanner()}>
      <NotFoundPage />
    </AppShell>
  ),
});

/** SCR-01 and its outcome pages: "PMS" and Help only; no session needed (09 §3.2). */
export const publicLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'public',
  component: PublicLayout,
});

function PublicLayout(): ReactNode {
  const { api, system } = publicLayout.useRouteContext();
  const notice = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice);
  return (
    <AppShell
      variant="minimal"
      homeHref={SITE_HOME}
      banners={environmentBanner()}
      // before sign-in the only notice is the network's; a pause or a lock is an outcome page there (09 §4.1)
      notice={systemNotice(notice === 'network' ? notice : null, api)}
    >
      <PageOutlet>
        <Outlet />
      </PageOutlet>
    </AppShell>
  );
}

/** Every signed-in page. Its `beforeLoad` is the session bootstrap; nothing under it loads first. */
export const signedInLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  beforeLoad: async ({ context, location }) => ({ session: await bootstrapSession(context, location) }),
  // a bootstrap slower than 300 ms shows the signed-in frame's shape (the sidebar, the top bar), then the shell paints once (12 CMP-64 states)
  pendingComponent: () => <AppShell variant="pending" homeHref={SITE_HOME} banners={environmentBanner()} />,
  // no session to draw a navigation from: the outcome in the minimal frame
  errorComponent: (props: ErrorComponentProps) => (
    <AppShell variant="minimal" homeHref={SITE_HOME} banners={environmentBanner()}>
      <RouteErrorPage error={props.error} />
    </AppShell>
  ),
  component: SignedInLayout,
});

function SignedInLayout(): ReactNode {
  const { api, system, queryClient, session } = signedInLayout.useRouteContext();
  const state = useSyncExternalStore(system.subscribe, system.getSnapshot);
  const location = useLocation();
  const router = useRouter();
  const items = useMemo(() => navFor(session.capabilities), [session]);
  const groups = useMemo(() => navGroupsFor(session.capabilities), [session]);
  const current = currentNavItem(items, location.pathname, location.searchStr);
  // the navigation item the page belongs to; a page outside every section (a check-in, "Page not found") names itself
  const title = pageTitle(router);
  // ... named in the top bar only when it differs from the page's own heading (a detail page, a tab that is its own item)
  const section = sectionToShow(items.find((item) => item.id === current?.id)?.label ?? title, title);
  // Maintenance at the layout's first paint (the session's `locked` mode) is the visit's first page, not an arrival.
  const painted = useRef(false);
  useEffect(() => {
    painted.current = true;
  }, []);

  const gone = useSessionEnd(state.session, system, queryClient);

  return (
    <>
      <AppShell
        variant="signed-in"
        homeHref={SITE_HOME}
        nav={<RoleNav groups={groups} current={current} />}
        {...(section === undefined ? {} : { section })}
        // while an admin views as someone, the bar's chip says so beside the banner under it (API-347)
        status={isViewingAs(session) ? <ViewingChip name={session.person.displayName} /> : null}
        tour={<TourItem />}
        help={(placement) => <HelpMenu placement={placement} />}
        person={(placement) => <PersonMenu api={api} session={session} placement={placement} />}
        // while an admin views as someone, the bar that says so and ends it sits under the environment's (API-347)
        banners={
          <>
            {environmentBanner()}
            {viewAsBanner(session, api)}
          </>
        }
        notice={systemNotice(state.notice, api)}
      >
        {/* the one box a page change cross-fades (pageTransition.tsx); the header above it never animates */}
        <PageOutlet>{state.maintenance ? <MaintenancePage api={api} arrived={painted.current} /> : gone ? null : <Outlet />}</PageOutlet>
      </AppShell>
      {/* once per signed-in page, outside the routed content: toast() from any screen lands here, and the tours run here.
          No tour while the PMS is in maintenance: its preferences read would answer, and any answer ends that page. */}
      <ToastRegion />
      {state.maintenance || gone ? null : <TourHost api={api} session={session} />}
    </>
  );
}

/**
 * Any other path: "Page not found" inside the signed-in shell (UX-16). It sits under the bootstrap, so a signed-out
 * visit to any path goes to sign-in first, and the paths that exist are never told apart from those that don't.
 */
export const notFoundRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '$',
  staticData: { title: NOT_FOUND_TITLE },
  component: NotFoundPage,
});
