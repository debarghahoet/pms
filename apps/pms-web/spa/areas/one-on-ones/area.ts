import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { ONE_ON_ONES } from './copy.ts';

const OneOnOnesPage = lazyPage(() => import('./pages.tsx'), 'OneOnOnesPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const oneOnOnesRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/one-on-ones',
  staticData: { title: ONE_ON_ONES.title },
  component: OneOnOnesPage,
});

/** One-on-ones: meetings between two people, with agendas and notes. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const oneOnOnesArea = {
  // the navigation item's id (contracts' NAV_ITEMS), which the prefetch matches areas by; the path keeps its hyphens
  id: 'one_on_ones',
  routes: [oneOnOnesRoute],
  prefetch: OneOnOnesPage.preload,
} as const satisfies Area;
