import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { rootRoute } from '../../routing/root.tsx';

const MePage = lazyPage(() => import('./pages.tsx'), 'MePage');

/** Me (09 §3.1): My performance (SCR-03). */
export const meArea = {
  id: 'me',
  routes: [
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/me',
      staticData: { title: 'My performance' },
      component: MePage,
    }),
  ],
  prefetch: MePage.preload,
} as const satisfies Area;
