// pms-web: the Hono API in front of the SPA's static assets (07 §7.3, 08 §2.1). The pipeline is §7.1's: request
// id → secure headers → the route's own steps (body limit, rate limit, session, CSRF, zod) → handler → error mapper
// → log line. The routes come from the registry in routes.ts, built from `env` once per isolate (§A4.1a), and from
// the record module's check-in sub-app, which every build serves.
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { personaDirectory } from '@pms/access';
import { type ContentKeys, contentKeys, importKeks } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import { checkinRoutes } from '@pms/record';
import {
  type AppDeps,
  type AppEnv,
  type Bindings,
  bodyLimit,
  csrf,
  errorResponse,
  named,
  origin,
  principal,
  rateLimit,
  requestContext,
  requireSession,
  sessionKey,
} from './http';
import { PERSONAS } from '../../../db/seed/personas.ts';
import { registerRoutes, routeKey, routeTable } from './routes';

export type { AppDeps, Bindings } from './http';

/** What the deployed Worker is built with: the seed's personas (WI-LL-07) and, until Google's adapter is wired, no
 * identity provider, so no build serves API-001 or API-002. */
export function defaultDeps(): AppDeps {
  return { personas: personaDirectory(PERSONAS) };
}

/**
 * The content keys (08 §12.1): the KEKs from CONTENT_KEK_V<n> and KEK_CURRENT, imported on first use, and the data
 * keys unwrapped since, kept for as long as the app (an isolate builds one, `appFor`). An import that fails is not
 * kept, so each request tries again; until one succeeds, only the routes that seal or open content refuse.
 */
export function contentKeyCache(): (env: Partial<Bindings>) => Promise<ContentKeys> {
  let kept: Promise<ContentKeys> | undefined;
  return (env) => {
    if (kept === undefined) {
      const p = importKeks({ ...env }).then(contentKeys);
      kept = p;
      p.catch(() => {
        if (kept === p) kept = undefined;
      });
    }
    return kept;
  };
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
  // The check-in routes (WI-LL-15: API-010, API-012, API-014 to API-020) in every build, as a sub-app because
  // RouteDef takes only GET and POST. Each gets the API's §7.1 steps; its errors reach this app's mapper.
  const keys = contentKeyCache();
  app.route(
    '/',
    checkinRoutes<AppEnv>({
      steps: (r) => [named(r.id, r.method, r.path), bodyLimit, rateLimit('RL_API', sessionKey), requireSession, csrf],
      context: async (c) => {
        const p = principal(c);
        return {
          db: c.env.DB,
          budget: c.var.budget,
          now: c.var.now,
          actor: { personId: p.personId, personRef: p.personRef },
          audit: { ...(await origin(c)), sessionIdHash: p.sessionIdHash },
          keys: await keys(c.env),
        };
      },
    }),
  );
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
