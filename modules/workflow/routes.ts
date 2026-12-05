// My tasks (API-007; 08 §7.3) as a Hono sub-app at its catalogue path, mounted as the check-in routes are:
// `app.route('/', taskRoutes(deps))`, with the same `steps` (the mount's §7.1 steps per route) and a `context`
// without content keys or audit origin, as the read is metadata only. Errors reach the app's mapper unless `onError`
// is given. Handlers touch no database (handlers-no-db).
import { type ApiId, type HttpMethod, TASK_ENDPOINTS } from '@pms/contracts/api';
import { type Context, type Env, type ErrorHandler, Hono, type MiddlewareHandler } from 'hono';
import { myTasks, type TaskContext } from './tasks.ts';

/** One route this app serves, as the mount's steps see it. */
export interface TaskRoute {
  readonly id: ApiId;
  readonly method: HttpMethod;
  readonly path: string;
}

export interface TaskRoutesDeps<E extends Env> {
  /** The request's context from the mount's steps: its D1, budget, now and principal. */
  readonly context: (c: Context<E>) => TaskContext | Promise<TaskContext>;
  /** The mount's §7.1 steps for one route, run in order before its handler. */
  readonly steps?: (route: TaskRoute) => readonly MiddlewareHandler<E>[];
  /** An error answer for this app on its own (tests). Mounted, leave it out so errors reach the app's mapper (§7.2). */
  readonly onError?: ErrorHandler<E>;
}

export function taskRoutes<E extends Env>(deps: TaskRoutesDeps<E>): Hono<E> {
  const app = new Hono<E>();
  const { id, method, path } = TASK_ENDPOINTS['API-007'];
  app.on(method, [path], ...(deps.steps?.({ id, method, path }) ?? []), async (c: Context<E>) => c.json(await myTasks(await deps.context(c))));
  if (deps.onError !== undefined) app.onError(deps.onError);
  return app;
}
