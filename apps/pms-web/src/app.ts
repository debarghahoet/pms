// pms-web: the Hono API in front of the SPA's static assets (07 §7.3, 08 §2.1). The pipeline is §7.1's: request
// id → secure headers → the route's own steps (body limit, rate limit, session, CSRF, zod) → handler → error mapper
// → log line. The routes come from the registry in routes.ts, built from `env` once per isolate (§A4.1a), and from
// the record module's check-in sub-app, which every build serves.
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { googleIdentity, type IdentityProvider, personaDirectory } from '@pms/access';
import { type ContentKeys, contentKeys, importKeks } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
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
import { ingestKekaWebhook, type KekaWebhookPayload, verifyKekaSignature } from '../../../modules/pilot/index.ts';
import { istDate } from '@pms/platform/time';
import { productOf, registerRoutes, routeKey, routeTable } from './routes';
import { googleConfigured, googleFaults, signInOptionsRoute } from './routes/google';

export type { AppDeps, Bindings } from './http';

/** Google's adapter, one per isolate: it keeps Google's signing keys between requests and between builds. */
let google: IdentityProvider | undefined;

/**
 * What the deployed Worker is built with: the seed's personas (WI-LL-07) and, where the deploy's configuration can
 * finish a sign-in (`googleFaults` finds nothing), Google as the identity provider, in production and on staging
 * alike. Anywhere else the build has no provider, so it doesn't serve API-001 or API-002, and it says once which
 * bindings are wanting, by name.
 */
export function defaultDeps(env: Partial<Bindings> = {}): AppDeps {
  const personas = personaDirectory(PERSONAS);
  const faults = googleFaults(env);
  if (faults.length > 0) {
    log.warn('auth.google_not_served', { wanting: faults.join(',') });
    return { personas };
  }
  google ??= googleIdentity();
  return { personas, identity: google };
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
export function createApp(env: Partial<Bindings>, deps: AppDeps = defaultDeps(env)): Hono<AppEnv> {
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
  // A PRODUCT this build doesn't know fails closed: no API request is answered, and the log says why (routes.ts `productOf`).
  const product = productOf(env);
  if (product === 'unknown') {
    log.error('config.product_unknown', { product: String(env.PRODUCT).slice(0, 40) });
    app.use('/api/*', async () => {
      throw new AppError('INTERNAL', { reason: 'product_unknown' });
    });
  }
  const table = routeTable(env, deps);
  registerRoutes(app, table);
  // API-167, in every build: whether this one serves Google's sign-in, which SCR-01 asks before it offers the button.
  const googleServed = ['API-001', 'API-002'].every((id) => table.some((r) => r.id === id)) && googleConfigured(env);
  registerRoutes(app, [signInOptionsRoute(googleServed)]);
  // Keka employee ingestion webhook (D10 pilot exception; D-P5): registered ONLY in pilot builds with KEKA_WEBHOOK_SECRET set.
  // Sits outside session/CSRF middleware; authenticated via constant-time HMAC-SHA256 / secret header and rate-limited.
  if (product === 'pilot' && typeof env.KEKA_WEBHOOK_SECRET === 'string' && env.KEKA_WEBHOOK_SECRET.length >= 16) {
    app.post('/api/v1/webhooks/keka', bodyLimit, rateLimit('RL_SENSITIVE', (c) => c.req.header('cf-connecting-ip') ?? 'keka'), async (c) => {
      const secret = c.env.KEKA_WEBHOOK_SECRET ?? '';
      const rawBody = await c.req.text();
      if (!(await verifyKekaSignature(secret, rawBody, c.req.raw.headers))) {
        throw new AppError('UNAUTHENTICATED', { reason: 'keka_bad_signature' });
      }
      let payload: KekaWebhookPayload;
      try {
        payload = JSON.parse(rawBody) as KekaWebhookPayload;
      } catch {
        throw new AppError('VALIDATION_FAILED', { reason: 'keka_bad_json' });
      }
      const result = await ingestKekaWebhook(
        {
          db: c.env.DB,
          now: c.var.now,
          today: istDate(c.var.now),
          budget: c.var.budget,
          actor: { personId: 'system-keka', isAdmin: true, personRef: 'system-keka' },
          env: c.env as unknown as Readonly<Record<string, unknown>>,
          appOrigin: typeof c.env.APP_ORIGIN === 'string' ? c.env.APP_ORIGIN.replace(/\/+$/, '') : '',
          request: { ...(await origin(c)), sessionIdHash: 'keka-webhook' },
        },
        rawBody,
        payload,
      );
      return c.json(result, result.status === 'failed' ? 500 : 200);
    });
  }
  // The check-in routes (WI-LL-15: API-010, API-012, API-014 to API-020) in every build, as a sub-app because
  // RouteDef takes only GET and POST. Each gets the API's §7.1 steps; its errors reach this app's mapper.
  // The pilot serves no check-ins (nor does an unknown product, which serves no API).
  if (product === 'full') {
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
  }
  app.notFound((c) => errorResponse(c, new AppError('NOT_FOUND', { reason: 'no_route' })));
  app.onError((err, c) => errorResponse(c, err));
  return app;
}

const built = new Map<string, Hono<AppEnv>>();

/** This isolate's app for `env`, built on first use. */
export function appFor(env: Bindings): Hono<AppEnv> {
  // routeKey names the route table; whether Google's routes are in it depends on the configuration as well.
  const key = `${routeKey(env)}:${googleFaults(env).length === 0 ? 'google' : 'no-google'}`;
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
