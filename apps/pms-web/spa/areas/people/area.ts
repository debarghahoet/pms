import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { PEOPLE } from './copy.ts';

const PeoplePage = lazyPage(() => import('./pages.tsx'), 'PeoplePage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const peopleRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/people',
  staticData: { title: PEOPLE.title },
  component: PeoplePage,
});

/** People: the people admin and invitations. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const peopleArea = {
  id: 'people',
  routes: [peopleRoute],
  prefetch: PeoplePage.preload,
} as const satisfies Area;
