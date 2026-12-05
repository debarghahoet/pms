// The route registry (08 §7.3, §A4.1a guard 2). It is built from `env` once per isolate: a route exists only in
// the builds whose configuration allows it, and each route carries its own steps (§7.1), so a path no route
// claims answers like any unknown path. Handlers call modules and never touch D1 (LL-10, depcruise handlers-no-db).
import type { Hono } from 'hono';
import type { ApiId } from '@pms/contracts/api';
import { type AppEnv, type Bindings, named, type Step } from './http';

export interface RouteDef {
  readonly id: ApiId;
  readonly method: 'GET' | 'POST';
  readonly path: string;
  /** The route's own steps, in §7.1's order, ending with its handler. */
  readonly steps: readonly Step[];
}

/** What the registry reads from `env`: the environment and whether the persona code is set. */
export type RouteEnv = Partial<Pick<Bindings, 'ENVIRONMENT' | 'PERSONA_ACCESS_CODE'>>;

/** §A4.1a guard 1: both conditions, or nothing. */
export function personaEnabled(env: RouteEnv): boolean {
  const code = env.PERSONA_ACCESS_CODE;
  return env.ENVIRONMENT === 'staging' && typeof code === 'string' && code.trim().length > 0;
}

/** Builds are cached by what changes the table, so an isolate builds each table once. */
export function routeKey(env: RouteEnv): string {
  return personaEnabled(env) ? 'persona' : 'core';
}

const healthz: RouteDef = {
  id: 'API-006',
  method: 'GET',
  path: '/healthz',
  steps: [async (c) => c.json({ status: 'ok' })],
};

/** §A4.1a's API-163 and API-164: staging with the access code only. */
const personaRoutes: readonly RouteDef[] = [];

/** The routes this build serves, in registration order. */
export function routeTable(env: RouteEnv): readonly RouteDef[] {
  return [healthz, ...(personaEnabled(env) ? personaRoutes : [])];
}

export function registerRoutes(app: Hono<AppEnv>, routes: readonly RouteDef[]): void {
  for (const r of routes) app.on(r.method, r.path, named(r.id, r.method, r.path), ...r.steps);
}
