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
import { routesFor, workspaceRoutes } from './routes/workspace';
import { PILOT_WORKSPACE_ENDPOINTS } from '@pms/workspace';
import { PILOT_ENDPOINTS_SERVED } from '../../../modules/pilot/index.ts';

export type { RouteDef } from './http';

/** What the registry reads from `env`: the environment and whether the persona code is set. */
export type RouteEnv = Partial<Pick<Bindings, 'ENVIRONMENT' | 'PERSONA_ACCESS_CODE' | 'PRODUCT'>>;

/** Which product a deploy serves: the full one (`PRODUCT` absent or empty), the pilot, or a value this build doesn't know. */
export type Product = 'full' | 'pilot' | 'unknown';

/** Fails closed: only the two known values name a product, and anything else is `unknown`, which serves no API at all (app.ts). */
export function productOf(env: RouteEnv): Product {
  const value = env.PRODUCT;
  if (value === undefined || value === '') return 'full';
  return value === 'pilot' ? 'pilot' : 'unknown';
}

/** §A4.1a guard 1: both conditions, or nothing. */
export function personaEnabled(env: RouteEnv): boolean {
  return env.ENVIRONMENT === 'staging' && present(env.PERSONA_ACCESS_CODE);
}

/** Builds are cached by what changes the table, so an isolate builds each table once. */
export function routeKey(env: RouteEnv): string {
  return `${productOf(env)}:${personaEnabled(env) ? 'persona' : 'core'}`;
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
  const product = productOf(env);
  const sessionAndAuth = [healthz(), ...google, logout, stepUpRoute(deps.personas, personaOn, deps.identity), session];
  const personaRoutesOn = personaOn ? personaRoutes(deps.personas, googleServed) : [];
  // The pilot serves health, sign-in and the session, an allowlist of the workspace and its own endpoints; every other
  // path answers as an unknown one. An unknown product serves none of the API (app.ts answers /api/* with 500 for it).
  if (product === 'pilot') return [...sessionAndAuth, ...routesFor(PILOT_WORKSPACE_ENDPOINTS), ...routesFor(PILOT_ENDPOINTS_SERVED), ...personaRoutesOn];
  if (product === 'unknown') return [healthz()];
  return [
    ...sessionAndAuth,
    tasks,
    // The workspace (API-200 to API-359), in every build: its modules' endpoint tables through one adapter.
    ...workspaceRoutes(),
    ...personaRoutesOn,
  ];
}

export function registerRoutes(app: Hono<AppEnv>, routes: readonly RouteDef[]): void {
  for (const r of routes) app.on(r.method, r.path, named(r.id, r.method, r.path), ...r.steps);
}
