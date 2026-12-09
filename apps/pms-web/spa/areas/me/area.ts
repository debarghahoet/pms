import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { ME } from './copy.ts';

const MePage = lazyPage(() => import('./pages.tsx'), 'MePage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const meRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/me',
  staticData: { title: ME.title },
  component: MePage,
});

/** Me (09 §3.1): My performance (SCR-03). */
export const meArea = {
  id: 'me',
  routes: [meRoute],
  prefetch: MePage.preload,
} as const satisfies Area;
