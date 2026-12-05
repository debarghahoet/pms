// pms-web's request pipeline (08 §7.1): the bindings, the per-request context, the error mapper, the log line
// and the per-route steps (body limit, rate limit, CSRF, zod). Routes attach only the steps they need, so a
// path that no route claims gets none of them and answers 404 like any other unknown path (§A4.1a guard 2).
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { CSRF_HEADER, CSRF_HEADER_VALUE, REQUEST_ID_HEADER } from '@pms/contracts/api';
import { AppError, type ErrorCode, toAppError, toErrorBody } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { log } from '@pms/platform/log';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { type IsoInstant, nowUtc } from '@pms/platform/time';
import type { SessionPrincipal } from '@pms/access';

export interface Bindings {
  DB: D1Database;
  ASSETS: Fetcher;
  /** 08 §7.1: 120 a minute per session. */
  RL_API: RateLimit;
  /** 08 §7.1: 10 a minute per session on auth, step-up, exports, case, break-glass and kill-switch routes. */
  RL_SENSITIVE: RateLimit;
  /** §A4.1 (T-046): 60 a minute per client address on the sign-in routes. A route that needs it refuses without it. */
  RL_SIGNIN?: RateLimit;
  APP_ORIGIN: string;
  ALLOWED_HD: string;
  ENVIRONMENT: string;
  OIDC_CLIENT_ID?: string;
  // Secrets (08 §12.1): set with `wrangler secret put`, never in a file. Absent until set, so every use checks.
  OIDC_CLIENT_SECRET?: string;
  /** 32 bytes, base64url: seals `__Host-pms_auth` (§8.1). */
  COOKIE_KEY?: string;
  /** Hashed with the session id, so D1 never holds a usable id (§8.1). */
  SESSION_PEPPER?: string;
  /** §A4.1a: staging only. With ENVIRONMENT = 'staging' it turns on the persona sign-in. */
  PERSONA_ACCESS_CODE?: string;
}

export interface Vars {
  rid: string;
  /** The request's now (LL-05): one instant for every check and write in the request. */
  now: IsoInstant;
  budget: Budget;
  /** The catalogue id and pattern of the route that claimed the request, for the log line. */
  route?: string;
  principal?: SessionPrincipal;
  code?: ErrorCode;
}

export type AppEnv = { Bindings: Bindings; Variables: Vars };
export type AppContext = Context<AppEnv>;
export type Step = MiddlewareHandler<AppEnv>;

/** 08 §7.1: bodyLimit 64 KB. */
export const BODY_LIMIT_BYTES = 64 * 1024;
/** The rate limits are per minute (§7.1, §A4.1), so a refused request may retry after one. */
const RETRY_AFTER_S = '60';

export const SESSION_COOKIE = 'pms_sid';
/** `__Host-` prefix: Secure, Path=/ and no Domain (§8.1), enforced by Hono's helper. */
export const HOST_COOKIE = { prefix: 'host', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' } as const;

/** First and last: the request id, the request's clock and budget, and the §15.1 log line. */
export const requestContext: Step = async (c, next) => {
  const started = Date.now();
  const rid = uuid();
  c.set('rid', rid);
  c.set('now', nowUtc());
  c.set('budget', new Budget(REQUEST_LIMITS));
  await next();
  c.header(REQUEST_ID_HEADER, rid);
  const use = c.var.budget.usage();
  log.request({
    rid,
    w: 'pms-web',
    route: c.var.route ?? 'unmatched',
    status: c.res.status,
    ms: Date.now() - started,
    q: use.q,
    rr: use.rr,
    rw: use.rw,
    code: c.var.code ?? null,
    batch: null,
    sess: c.var.principal?.sessionIdHash ?? null,
  });
};

function fromHttpException(e: HTTPException): AppError {
  if (e.status === 413) return new AppError('PAYLOAD_TOO_LARGE', { reason: 'http_413' });
  if (e.status === 400) return new AppError('VALIDATION_FAILED', { reason: 'http_400' });
  return new AppError('INTERNAL', { reason: `http_${e.status}`, cause: e });
}

/** The error mapper (§7.2, LL-18): one body shape, the code's status, and the failure logged by class (§15.3). */
export function errorResponse(c: AppContext, err: unknown): Response {
  const e = err instanceof HTTPException ? fromHttpException(err) : toAppError(err);
  c.set('code', e.code);
  log.with({ rid: c.var.rid, route: c.var.route ?? 'unmatched' }).failure('request.failed', e);
  if (e.code === 'RATE_LIMITED') c.header('Retry-After', RETRY_AFTER_S);
  // An ended session's cookie is useless; clearing it sends the next page to sign-in (§8.3).
  if (e.code === 'SESSION_ENDED') deleteCookie(c, SESSION_COOKIE, HOST_COOKIE);
  return c.json(toErrorBody(e, c.var.rid), e.status as 400);
}

/** A secret the route needs. A missing or short value is a deployment fault: the route refuses, it never runs without it. */
export function secret(c: AppContext, name: 'SESSION_PEPPER' | 'COOKIE_KEY' | 'OIDC_CLIENT_SECRET' | 'PERSONA_ACCESS_CODE'): string {
  const value = c.env[name];
  if (typeof value !== 'string' || value.trim().length < 32) throw new AppError('INTERNAL', { reason: `secret_missing:${name}` });
  return value;
}

/** Names the request for the log line; the first step of every route. */
export function named(id: string, method: string, path: string): Step {
  const route = `${id} ${method} ${path}`;
  return async (c, next) => {
    c.set('route', route);
    await next();
  };
}

/** The declared length, checked before anything reads the body (§7.1's order); readJson checks what arrives. */
export const bodyLimit: Step = async (c, next) => {
  const declared = c.req.header('content-length');
  if (declared !== undefined && !(Number(declared) <= BODY_LIMIT_BYTES)) throw new AppError('PAYLOAD_TOO_LARGE', { reason: 'body_limit' });
  await next();
};

/** The client's address as Cloudflare reports it, or null (it is a limiter key and a /24 or /48 prefix only). */
export function clientIp(c: AppContext): string | null {
  return c.req.header('cf-connecting-ip') ?? null;
}

type Limiter = 'RL_API' | 'RL_SENSITIVE' | 'RL_SIGNIN';

/** A rate limit (§7.1, §A4.1): over it, 429 RATE_LIMITED with Retry-After, before anything reaches D1. */
export function rateLimit(binding: Limiter, keyOf: (c: AppContext) => string | Promise<string>): Step {
  return async (c, next) => {
    const limiter = c.env[binding];
    if (limiter === undefined) throw new AppError('INTERNAL', { reason: `binding_missing:${binding}` });
    const { success } = await limiter.limit({ key: await keyOf(c) });
    if (!success) throw new AppError('RATE_LIMITED', { reason: `limit:${binding}` });
    await next();
  };
}

/** CSRF (§7.1): every non-GET request sends `X-PMS-Request: 1` and comes from this origin. Otherwise 403. */
export const csrf: Step = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    if (c.req.header(CSRF_HEADER) !== CSRF_HEADER_VALUE) throw new AppError('FORBIDDEN', { reason: 'csrf_header' });
    const site = c.req.header('sec-fetch-site');
    if (site !== undefined) {
      if (site !== 'same-origin') throw new AppError('FORBIDDEN', { reason: 'csrf_site' });
    } else {
      const origin = c.req.header('origin');
      if (origin === undefined || typeof c.env.APP_ORIGIN !== 'string' || origin !== c.env.APP_ORIGIN) {
        throw new AppError('FORBIDDEN', { reason: 'csrf_origin' });
      }
    }
  }
  await next();
};

function invalid(error: z.ZodError, reason: string): AppError {
  const fields = [...new Set(error.issues.map((i) => i.path.map(String).join('.')))].slice(0, 20);
  return new AppError('VALIDATION_FAILED', { details: { fields }, reason });
}

/** The query string against its schema (§7.1 zod step). Field paths go back; values never do. */
export function readQuery<S extends z.ZodType>(c: AppContext, schema: S): z.output<S> {
  const parsed = schema.safeParse(c.req.query());
  if (!parsed.success) throw invalid(parsed.error, 'query_invalid');
  return parsed.data;
}

/** A JSON body against its schema, within the body limit. */
export async function readJson<S extends z.ZodType>(c: AppContext, schema: S): Promise<z.output<S>> {
  if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    throw new AppError('VALIDATION_FAILED', { details: { fields: [] }, reason: 'content_type' });
  }
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > BODY_LIMIT_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', { reason: 'body_limit' });
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError('VALIDATION_FAILED', { details: { fields: [] }, reason: 'json_malformed' });
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalid(parsed.error, 'body_invalid');
  return parsed.data;
}
