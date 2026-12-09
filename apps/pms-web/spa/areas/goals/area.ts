import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { GOALS } from './copy.ts';

const GoalsPage = lazyPage(() => import('./pages.tsx'), 'GoalsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const goalsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/goals',
  staticData: { title: GOALS.title },
  component: GoalsPage,
});

/** Goals: objectives and their key results, as a hierarchy. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const goalsArea = {
  id: 'goals',
  routes: [goalsRoute],
  prefetch: GoalsPage.preload,
} as const satisfies Area;
