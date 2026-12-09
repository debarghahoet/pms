import { Id } from '@pms/contracts/api';
import { createRoute, notFound } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { REVIEWS } from './copy.ts';
import { currentTab, reviewsSearch, tabsFor } from './model.ts';
import { loadReview, loadReviews } from './queries.ts';
import { ReviewPending, ReviewsPending } from './skeleton.tsx';
import { preloadTab } from './tabs.ts';

const ReviewsPage = lazyPage(() => import('./pages.tsx'), 'ReviewsPage');
const ReviewPage = lazyPage(() => import('./review/ReviewPage.tsx'), 'ReviewPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const reviewsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/reviews',
  staticData: { title: REVIEWS.title },
  validateSearch: reviewsSearch,
  // The tab and the cycle change what is read; the drawers (`detail`, `person`, `new`) and the filter (`show`) do not, so
  // opening a record leaves the list as it is.
  loaderDeps: ({ search }) => ({ tab: search.tab, cycle: search.cycle }),
  loader: {
    handler: async ({ context, deps }) => {
      const { capabilities } = context.session;
      const tab = currentTab({ tab: deps.tab }, tabsFor(capabilities));
      // the tab's code comes with its data, so the page renders with both
      const [loaded] = await Promise.all([
        loadReviews(context.queryClient, context.api, { tab, cycle: deps.cycle }, capabilities.includes('workspace.manager') || capabilities.includes('workspace.admin')),
        preloadTab(tab),
      ]);
      return loaded;
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: ReviewsPending,
  component: ReviewsPage,
});

const reviewRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/reviews/$id',
  staticData: { title: REVIEWS.review.title },
  // an id of the wrong shape names nothing: "Page not found", as an unknown one does
  loader: {
    handler: ({ context, params }) => {
      if (!Id.safeParse(params.id).success) throw notFound();
      return loadReview(context.queryClient, context.api, params.id);
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: ReviewPending,
  component: ReviewPage,
});

/** Reviews: performance reviews and grades (docs/dev/workspace-ui.md). */
export const reviewsArea = {
  id: 'reviews',
  routes: [reviewsRoute, reviewRoute],
  prefetch: () => Promise.all([ReviewsPage.preload(), ReviewPage.preload()]).then(() => {}),
} as const satisfies Area;
