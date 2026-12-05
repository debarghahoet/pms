// pms-web: the Hono API in front of the SPA's static assets (07 §7.3, 08 §2.1). The pipeline is §7.1's: request
// id → secure headers → the route's own steps (body limit, rate limit, session, CSRF, zod) → handler → error mapper
// → log line. The routes come from the registry in routes.ts, built from `env` once per isolate (§A4.1a).
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { personaDirectory } from '@pms/access';
import { AppError } from '@pms/platform/errors';
import { type AppDeps, type AppEnv, type Bindings, errorResponse, requestContext } from './http';
import { PERSONAS } from '../../../db/seed/personas.ts';
import { registerRoutes, routeKey, routeTable } from './routes';

export type { AppDeps, Bindings } from './http';

/** What the deployed Worker is built with: the seed's personas (WI-LL-07) and, until Google's adapter is wired, no
 * identity provider, so no build serves API-001 or API-002. */
export function defaultDeps(): AppDeps {
  return { personas: personaDirectory(PERSONAS) };
}

/** The app for one configuration: its routes are fixed when it is built. */
export function createApp(env: Partial<Bindings>, deps: AppDeps = defaultDeps()): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', requestContext);
  // API and auth responses: nothing to render, nothing to frame, never cached (NFR-16).
  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      referrerPolicy: 'no-referrer',
      strictTransportSecurity: 'max-age=63072000; includeSubDomains',
      xFrameOptions: 'DENY',
      crossOriginResourcePolicy: 'same-origin',
    }),
  );
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  registerRoutes(app, routeTable(env, deps));
  app.notFound((c) => errorResponse(c, new AppError('NOT_FOUND', { reason: 'no_route' })));
  app.onError((err, c) => errorResponse(c, err));
  return app;
}

const built = new Map<string, Hono<AppEnv>>();

/** This isolate's app for `env`, built on first use. */
export function appFor(env: Bindings): Hono<AppEnv> {
  const key = routeKey(env);
  let app = built.get(key);
  if (app === undefined) {
    app = createApp(env);
    built.set(key, app);
  }
  return app;
}

/** The Worker's handler (src/index.ts). */
export const app = {
  fetch: (request: Request, env: Bindings, ctx: ExecutionContext): Response | Promise<Response> => appFor(env).fetch(request, env, ctx),
};
