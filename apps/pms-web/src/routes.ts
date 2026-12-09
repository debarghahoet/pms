// The route registry (08 §7.3, §A4.1a guard 2). It is built from `env` once per isolate: a route exists only in
// the builds whose configuration allows it, and each route carries its own steps (§7.1), so a path no route
// claims answers like any unknown path. Handlers call modules and never touch D1 (LL-10, depcruise handlers-no-db).
import type { Hono } from 'hono';
import { healthReader } from './health';
import { type AppDeps, type AppEnv, type Bindings, named, present, type RouteDef } from './http';
import { stepUpRoute } from './routes/auth';
import { googleRoutes } from './routes/google';
import { personaRoutes } from './routes/persona';
import { logout, session } from './routes/session';
import { tasks } from './routes/tasks';
import { workspaceRoutes } from './routes/workspace';

export type { RouteDef } from './http';

/** What the registry reads from `env`: the environment and whether the persona code is set. */
export type RouteEnv = Partial<Pick<Bindings, 'ENVIRONMENT' | 'PERSONA_ACCESS_CODE'>>;

/** §A4.1a guard 1: both conditions, or nothing. */
export function personaEnabled(env: RouteEnv): boolean {
  return env.ENVIRONMENT === 'staging' && present(env.PERSONA_ACCESS_CODE);
}

/** Builds are cached by what changes the table, so an isolate builds each table once. */
export function routeKey(env: RouteEnv): string {
  return personaEnabled(env) ? 'persona' : 'core';
}

/** API-006 (§7.3): public, no session and no limiter, as JOB-24 calls it; its reader keeps an answer 30 seconds. */
function healthz(): RouteDef {
  const health = healthReader();
  return { id: 'API-006', method: 'GET', path: '/healthz', steps: [async (c) => c.json(await health(c.env.DB, c.var.now, c.var.budget))] };
}

/** The routes this build serves, in registration order. */
export function routeTable(env: RouteEnv, deps: AppDeps): readonly RouteDef[] {
  const personaOn = personaEnabled(env);
  // API-001 and API-002 come with an identity provider: Google's, in a deploy whose configuration can finish a
  // sign-in (app.ts's defaultDeps). A build without one doesn't serve them.
  const google = deps.identity === undefined ? [] : googleRoutes(deps.identity);
  const googleServed = ['API-001', 'API-002'].every((id) => google.some((r) => r.id === id));
  return [
    healthz(),
    ...google,
    logout,
    stepUpRoute(deps.personas, personaOn, deps.identity),
    session,
    tasks,
    // The workspace (API-200 to API-359), in every build: its modules' endpoint tables through one adapter.
    ...workspaceRoutes(),
    ...(personaOn ? personaRoutes(deps.personas, googleServed) : []),
  ];
}

export function registerRoutes(app: Hono<AppEnv>, routes: readonly RouteDef[]): void {
  for (const r of routes) app.on(r.method, r.path, named(r.id, r.method, r.path), ...r.steps);
}
