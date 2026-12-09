import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { INSIGHTS } from './copy.ts';

const InsightsPage = lazyPage(() => import('./pages.tsx'), 'InsightsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const insightsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/insights',
  staticData: { title: INSIGHTS.title },
  component: InsightsPage,
});

/**
 * Insights: how goals, feedback and reviews are going across a team or the company, for managers and admins. A stub:
 * its module adds its routes here (docs/dev/workspace-ui.md).
 */
export const insightsArea = {
  id: 'insights',
  routes: [insightsRoute],
  prefetch: InsightsPage.preload,
} as const satisfies Area;
