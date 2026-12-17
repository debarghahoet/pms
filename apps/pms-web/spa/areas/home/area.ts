import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { HOME_PAGE } from './copy.ts';
import { homeSearch } from './route.ts';
import { loadHome } from './queries.ts';
import { HomePending } from './skeleton.tsx';

const HomePage = lazyPage(() => import('./pages.tsx'), 'HomePage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const homeRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/home',
  staticData: { title: HOME_PAGE.title },
  // The period is in the address, so a view can be bookmarked and Back returns to the one before.
  validateSearch: homeSearch,
  loaderDeps: ({ search }) => ({ period: search.period }),
  // What this visit read in the last minute is kept (shared/load.ts, KEPT_FRESH_MS), so a return to a quarter paints it at once; older, or after a
  // write, the read runs again and the return waits for it as a first visit does: the router's default would paint the data it kept and then swap
  // in the new (11 §11.4 rule 4).
  loader: { handler: ({ context, deps }) => loadHome(context.queryClient, context.api, deps.period, context.session.capabilities), staleReloadMode: 'blocking' },
  pendingComponent: HomePending,
  component: HomePage,
});

/** Home: where `/` lands. The dashboard: what needs the person, then where their goals, targets and reviews stand. */
export const homeArea = {
  id: 'home',
  routes: [homeRoute],
  prefetch: HomePage.preload,
} as const satisfies Area;
