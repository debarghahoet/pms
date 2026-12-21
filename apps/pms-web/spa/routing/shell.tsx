// The route tree's frame (08 §2.6, 12 CMP-64): the root, the public layout for SCR-01 and its outcome pages, and the
// signed-in layout, whose session bootstrap resolves before its shell paints (11 §11.4 rule 1).
import { AppShell, Banner, RoleNav, ShellBellStandIn, ToastRegion, useWide } from '@pms/ui';
import type { QueryClient } from '@tanstack/react-query';
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  useLocation,
  useMatches,
  useRouter,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Session } from '@pms/contracts/api';
import type { ApiClient, SystemStore } from '../apiClient.ts';
import { TourHost } from '../shared/tour/TourHost.tsx';
// the banner's own file, not the folder's index, which reaches this shell back through the workspace hook
import { viewAsBanner, viewAsBannerFromHint } from '../shared/viewAs/ViewAsBanner.tsx';
import { currentNavItem, navFor, navGroupsFor } from './nav.ts';
import { systemNotice } from './notices.tsx';
import { MaintenancePage, NotFoundPage, RouteErrorPage } from './outcomes.tsx';
import { PageOutlet } from './pageTransition.tsx';
import { PersonMenu } from './personMenu.tsx';
import { PilotBell, pilotNavItem, usePilotUnread } from './pilotBell.tsx';
import { PRODUCT, type Product } from './product.ts';
import { NOT_FOUND_TITLE } from './routeOutcomes.ts';
import { hintedSession, pageHint, roleKey } from './pageHint.ts';
import { bootstrapSession, useCachedSession } from './session.ts';
import { useSessionEnd } from './useSessionEnd.ts';

/** What every route's `beforeLoad` and loader receive. Tests pass their own client and store. */
export interface RouterContext {
  queryClient: QueryClient;
  api: ApiClient;
  system: SystemStore;
  /** Which product's router this is (router.tsx); absent means the build's own. For the redirects that name the site's home. */
  product?: Product;
}

/**
 * Home, the workspace's dashboard, for every role: where "PMS" and the site root go, and where a sign-in that names
 * no return address lands (the Worker's HOME_PATH, apps/pms-web/src/routes/google.ts, says the same). The pilot has
 * no Home: its site's home is My KPIs, and `/home`, where the sign-in lands, goes there (router.tsx).
 */
export const SITE_HOME = PRODUCT === 'pilot' ? '/kpis' : '/home';

/** The site's home for a router's product: tests build both products' routers in one build. */
export const siteHomeFor = (product: Product | undefined): typeof SITE_HOME | '/kpis' => ((product ?? PRODUCT) === 'pilot' ? '/kpis' : SITE_HOME);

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

/**
 * Every signed-in page. Its `beforeLoad` is the session bootstrap; nothing under it loads first. The layout is also its own
 * `pendingComponent`: the router keeps a pending layout on the screen until the whole route has loaded (a child's own pending
 * component is never offered while the layout's is up), so the shell it draws while loading is the same component the loaded
 * page sits in, and the page's skeleton is drawn in its place from the first paint (`SignedInLayout`, below).
 */
export const signedInLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  beforeLoad: async ({ context, location }) => ({ session: await bootstrapSession(context, location) }),
  // the frame is drawn at once (no 300 ms wait): the first paint of a visit is the shell's shape and the page's skeleton (12 CMP-64 states)
  pendingMs: 0,
  pendingComponent: SignedInLayout,
  // no session to draw a navigation from: the outcome in the minimal frame
  errorComponent: (props: ErrorComponentProps) => (
    <AppShell variant="minimal" homeHref={SITE_HOME} banners={environmentBanner()}>
      <RouteErrorPage error={props.error} />
    </AppShell>
  ),
  component: SignedInLayout,
});

/**
 * The page a layout that is still loading shows: the route's own skeleton (its `pendingComponent`), in the page's box, under the route's
 * title. Before the session read answers it is drawn for the role the sign-in left in the page-shape hint, so it has its final boxes from the
 * first paint; the key is that role, so a hint that proves wrong (another person's, an old role) redraws it, as a new element, once the
 * session has answered, and a right one is not touched.
 */
function PendingPage({ role }: { role: string }): ReactNode {
  const router = useRouter();
  const matches = useMatches();
  const leaf = matches.at(-1);
  const Skeleton = leaf === undefined || leaf.routeId === signedInLayout.id ? undefined : router.routesById[leaf.routeId]?.options.pendingComponent;
  return <Fragment key={role}>{Skeleton ? <Skeleton /> : null}</Fragment>;
}

function SignedInLayout(): ReactNode {
  const context = signedInLayout.useRouteContext();
  const { api, system, queryClient } = context;
  // the bootstrap's answer, or none while it is still running (the layout is on the screen as its own pending component)
  const bootstrapped = useCachedSession(queryClient);
  const session: Session | undefined = context.session ?? bootstrapped;
  // what the sign-in left: the role's shape, which is what the navigation and the page's skeleton are drawn from until the session answers
  const [hint] = useState(pageHint);
  const stand = useMemo(() => hintedSession(), []);
  const capabilities = session?.capabilities ?? hint?.capabilities;
  const loading = signedInLayout.useMatch({ select: (match) => match.status === 'pending' });
  const state = useSyncExternalStore(system.subscribe, system.getSnapshot);
  const location = useLocation();
  // the router's own product (a test builds both products' routers in one build; a real build has one, which is PRODUCT)
  const product = context.product ?? PRODUCT;
  const items = useMemo(() => (capabilities ? navFor(capabilities, product) : []), [capabilities, product]);
  const groups = useMemo(() => (capabilities ? navGroupsFor(capabilities, product) : []), [capabilities, product]);
  const current = currentNavItem(items, location.pathname, location.searchStr);
  // Maintenance at the layout's first paint (the session's `locked` mode) is the visit's first page, not an arrival.
  const painted = useRef(false);
  useEffect(() => {
    painted.current = true;
  }, []);

  const gone = useSessionEnd(state.session, system, queryClient);
  // the pilot's notifications bell (ui-standards 3.9): the sidebar's Notifications item from 1024 px, with no top bar for it, and the top bar's bell below
  // it, in the loading frame too (a stand-in), so the bar is the same size throughout. Both open the popover (3.8a); the dot's count is read here, once.
  const pilot = product === 'pilot';
  const wide = useWide();
  const unread = usePilotUnread(api, location.pathname, pilot && session !== undefined);
  const bell = { api, queryClient, session, unread };

  // no session and no hint (a first visit, or after sign-out): the frame's shape, with a ghost navigation (its mark is not a control), and the page's skeleton
  if (capabilities === undefined) {
    return (
      <AppShell key="pending" variant="pending" homeHref={SITE_HOME} banners={environmentBanner()} actions={pilot && !wide ? <ShellBellStandIn /> : undefined}>
        <PageOutlet>
          <PendingPage role={roleKey(undefined)} />
        </PageOutlet>
      </AppShell>
    );
  }

  // With a hint the shell is the one the person will have, from the first paint: the navigation is the role's, and the person's own foot (their
  // name, the menu) is drawn as a stand-in in its box until the session says who they are, so the sidebar and the top bar never change size.
  return (
    <>
      <AppShell
        key="signed-in"
        variant="signed-in"
        homeHref={SITE_HOME}
        nav={<RoleNav groups={groups} current={current} {...(pilot ? { renderItem: pilotNavItem(bell) } : {})} />}
        // the phone's bell is the signed-in pilot's alone, below 1024 px; while the session loads it is the stand-in's box
        actions={pilot && !wide ? session ? <PilotBell {...bell} /> : <ShellBellStandIn /> : undefined}
        // while an admin views as someone the banner under the environment's says so, once (API-347); the tour and Help are in the person menu
        person={(placement) =>
          session ? <PersonMenu api={api} session={session} placement={placement} /> : <PersonMenu api={api} session={stand} placement={placement} placeholder />
        }
        // while an admin views as someone, the bar that says so and ends it sits under the environment's (API-347)
        banners={
          <>
            {environmentBanner()}
            {session ? viewAsBanner(session, api) : hint?.viewing ? viewAsBannerFromHint(hint.viewingUntil, api) : null}
          </>
        }
        notice={session ? systemNotice(state.notice, api) : undefined}
      >
        {/* the one box a page change cross-fades (pageTransition.tsx); the header above it never animates */}
        <PageOutlet>
          {state.maintenance ? <MaintenancePage api={api} arrived={painted.current} /> : gone ? null : loading ? <PendingPage role={roleKey(session ?? hint)} /> : <Outlet />}
        </PageOutlet>
      </AppShell>
      {/* once per signed-in page, outside the routed content: toast() from any screen lands here, and the tours run here.
          No tour while the PMS is in maintenance: its preferences read would answer, and any answer ends that page. Nor while the
          page is still a skeleton: the tour points at the page's own landmarks. */}
      <ToastRegion />
      {state.maintenance || gone || loading || !session || PRODUCT === 'pilot' ? null : <TourHost api={api} session={session} />}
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
