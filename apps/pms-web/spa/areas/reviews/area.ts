import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { REVIEWS } from './copy.ts';

const ReviewsPage = lazyPage(() => import('./pages.tsx'), 'ReviewsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const reviewsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/reviews',
  staticData: { title: REVIEWS.title },
  component: ReviewsPage,
});

/** Reviews: performance reviews and grades. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const reviewsArea = {
  id: 'reviews',
  routes: [reviewsRoute],
  prefetch: ReviewsPage.preload,
} as const satisfies Area;
