import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { rootRoute } from '../../routing/root.tsx';

const TasksPage = lazyPage(() => import('./pages.tsx'), 'TasksPage');

/** Tasks (09 §3.1): My tasks, the home for every role (SCR-02). */
export const tasksArea = {
  id: 'tasks',
  routes: [
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/tasks',
      staticData: { title: 'My tasks' },
      component: TasksPage,
    }),
  ],
  prefetch: TasksPage.preload,
} as const satisfies Area;
