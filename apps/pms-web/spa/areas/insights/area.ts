import { navItemsFor } from '@pms/contracts/api';
import { createRoute, notFound } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { INSIGHTS } from './copy.ts';
import { insightsSearch } from './search.ts';
import { loadInsights } from './queries.ts';
import { InsightsPending } from './skeleton.tsx';

const InsightsPage = lazyPage(() => import('./pages.tsx'), 'InsightsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const insightsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/insights',
  staticData: { title: INSIGHTS.title },
  validateSearch: insightsSearch,
  // Insights is for someone who leads people or an admin (the navigation shows it to no one else). The same session says so here, so an address
  // typed by someone else is the app's own "Page not found" at once, with no read the API would refuse (a console error) first.
  beforeLoad: ({ context }) => {
    if (!navItemsFor(context.session.capabilities).includes('insights')) throw notFound();
  },
  // Only the department changes what is read. The tab, the sort and the two drawers are views of the same answer, so
  // changing one leaves the figures as they are.
  loaderDeps: ({ search }) => ({ department: search.department }),
  loader: { handler: ({ context, deps }) => loadInsights(context.queryClient, context.api, deps.department), staleReloadMode: 'blocking' },
  pendingComponent: InsightsPending,
  component: InsightsPage,
});

/**
 * Insights: how goals, targets, one-on-ones, feedback and reviews are going across the people a manager leads, or
 * everyone for an admin: an overview of figures and a table of people, with the people behind a figure in a drawer.
 */
export const insightsArea = {
  id: 'insights',
  routes: [insightsRoute],
  prefetch: InsightsPage.preload,
} as const satisfies Area;
