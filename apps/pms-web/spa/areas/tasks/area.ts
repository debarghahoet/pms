import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';

const TasksPage = lazyPage(() => import('./pages.tsx'), 'TasksPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const tasksRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/tasks',
  staticData: { title: 'My tasks' },
  component: TasksPage,
});

/** Tasks (09 §3.1): My tasks, the home for every role (SCR-02). */
export const tasksArea = {
  id: 'tasks',
  routes: [tasksRoute],
  prefetch: TasksPage.preload,
} as const satisfies Area;
