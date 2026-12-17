import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { TASKS } from './copy.ts';
import { loadMyTasks } from './queries.ts';
import { tasksSearch } from './route.ts';
import { TasksPending } from './skeleton.tsx';

const TasksPage = lazyPage(() => import('./pages.tsx'), 'TasksPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const tasksRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/tasks',
  staticData: { title: TASKS.title },
  validateSearch: tasksSearch,
  // The list is read afresh unless this visit read it in the last minute and no write has come since (shared/load.ts, KEPT_FRESH_MS), and a return
  // that must read waits for it as a first visit does: the router's default would paint the list it kept and then swap in the new one (11 §11.4 rule 4).
  loader: { handler: ({ context }) => loadMyTasks(context.queryClient, context.api), staleReloadMode: 'blocking' },
  pendingComponent: TasksPending,
  component: TasksPage,
});

/** Tasks (09 §3.1): My tasks, the home for every role (SCR-02). */
export const tasksArea = {
  id: 'tasks',
  routes: [tasksRoute],
  prefetch: TasksPage.preload,
} as const satisfies Area;
