// pms-web: the Hono API in front of the SPA's static assets (07 §7.3, 08 §2.1).
// Routes arrive module by module (WI-LL-08 onwards) through src/routes.ts.
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { log } from '@pms/platform/log';

export interface Bindings {
  DB: D1Database;
  ASSETS: Fetcher;
  RL_API: RateLimit;
  RL_SENSITIVE: RateLimit;
  APP_ORIGIN: string;
  ALLOWED_HD: string;
  ENVIRONMENT: string;
}

export const app = new Hono<{ Bindings: Bindings }>();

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

app.get('/healthz', (c) => c.json({ status: 'ok' }));

const notFound = { error: { code: 'NOT_FOUND' } } as const;
app.all('/api/*', (c) => c.json(notFound, 404));
app.all('/auth/*', (c) => c.json(notFound, 404));
app.notFound((c) => c.json(notFound, 404));

app.onError((err, c) => {
  log.error('request.failed', { error: err.name, path: new URL(c.req.url).pathname });
  return c.json({ error: { code: 'INTERNAL' } }, 500);
});
