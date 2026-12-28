// pms-web's request pipeline (08 §7.1): the bindings, the per-request context, the error mapper, the log line
// and the per-route steps (body limit, rate limit, CSRF, zod). Routes attach only the steps they need, so a
// path that no route claims gets none of them and answers 404 like any other unknown path (§A4.1a guard 2).
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { type ApiId, CSRF_HEADER, CSRF_HEADER_VALUE, REQUEST_ID_HEADER, type Session } from '@pms/contracts/api';
import { AppError, type ErrorCode, toAppError, toErrorBody } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { log } from '@pms/platform/log';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { type IsoInstant, nowUtc } from '@pms/platform/time';
import {
  type IdentityProvider,
  ipPrefix,
  isSessionId,
  loadPrincipal,
  type PersonaDirectory,
  type RequestOrigin,
  type SessionPrincipal,
  sessionIdHash,
  sessionView,
  sha256Hex,
  uaHash,
} from '@pms/access';

export interface Bindings {
  DB: D1Database;
  ASSETS: Fetcher;
  /** 08 §7.1: 120 a minute per session. */
  RL_API: RateLimit;
  /** 08 §7.1: 10 a minute per session on auth, step-up, exports, case, break-glass and kill-switch routes. */
  RL_SENSITIVE: RateLimit;
  /** §A4.1 (T-046): 60 a minute per client address on the sign-in routes. A route that needs it refuses without it. */
  RL_SIGNIN?: RateLimit;
  /** The pilot's Keka webhook (pilot configs only): 120 a minute per client address, apart from the sensitive-route limiter's 10. */
  RL_WEBHOOK?: RateLimit;
  APP_ORIGIN: string;
  ALLOWED_HD: string;
  ENVIRONMENT: string;
  /**
   * Which product this deploy serves. Absent or empty: the full product, as it is today. "pilot": only the KPI-and-feedback
   * pilot's endpoints (routes.ts `productOf`). Any other value fails closed: every /api/* request answers 500.
   */
  PRODUCT?: string;
  OIDC_CLIENT_ID?: string;
  // Secrets (08 §12.1): set with `wrangler secret put`, never in a file. Absent until set, so every use checks.
  OIDC_CLIENT_SECRET?: string;
  /** 32 bytes, base64url: seals `__Host-pms_auth` (§8.1). */
  COOKIE_KEY?: string;
  /** Hashed with the session id, so D1 never holds a usable id (§8.1). */
  SESSION_PEPPER?: string;
  /**
   * The addresses that become HR admins at their first verified sign-in, comma-separated and compared lower case:
   * how an empty database gets its first person. A secret, because it holds real addresses. Absent means nobody.
   */
  BOOTSTRAP_ADMIN_EMAIL?: string;
  /** §A4.1a: staging only. With ENVIRONMENT = 'staging' it turns on the persona sign-in. */
  PERSONA_ACCESS_CODE?: string;
  /** Staging only, a secret: JSON `{ personaKey: workEmail }`, the real people the personas sign in as (routes/personaEmails.ts). */
  PERSONA_EMAILS?: string;
  /** §12.1, a var ("1"): which CONTENT_KEK_V<n> wraps new data keys. */
  KEK_CURRENT?: string;
  /**
   * §12.1: 32 bytes, base64url, wrapping the content data keys. Read only by the routes that seal or open content;
   * without it (or with a bad one) they answer INTERNAL and write nothing, and every other route works.
   */
  CONTENT_KEK_V1?: string;
  /**
   * Invitation email over SMTP (docs/runbooks/email.md), all secrets so no address or host is in the repository. Sending
   * is on when the five are set: SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USERNAME, SMTP_PASSWORD and MAIL_FROM
   * ("Performance <noreply@domain>"). ORG_NAME, also a secret, is the name the email's wording uses; it is optional.
   */
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USERNAME?: string;
  SMTP_PASSWORD?: string;
  MAIL_FROM?: string;
  ORG_NAME?: string;
  /**
   * Keka pilot integration (D10 pilot exception; docs/dev/pilot.md), all secrets set with `wrangler secret put`:
   * KEKA_CLIENT_ID, KEKA_CLIENT_SECRET and KEKA_API_KEY (Keka's API credentials), KEKA_COMPANY_URL (https://company.keka.com),
   * and KEKA_WEBHOOK_KEY, our own random value (32+ characters) that Keka sends back as the custom header X-PMS-Webhook-Key.
   */
  KEKA_CLIENT_ID?: string;
  KEKA_CLIENT_SECRET?: string;
  KEKA_API_KEY?: string;
  KEKA_COMPANY_URL?: string;
  KEKA_WEBHOOK_KEY?: string;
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

/** What a build is made with besides `env`: tests bring their own. */
export interface AppDeps {
  /** §A4.1a: the seed's personas, by key, with the person each signs in as. */
  readonly personas: PersonaDirectory;
  /**
   * §8.2's identity provider. Without one the build doesn't serve API-001 and API-002, and API-163 and API-167 report
   * Google sign-in as unavailable. The deployed build has Google's when its configuration is whole (app.ts).
   */
  readonly identity?: IdentityProvider;
}

/** A secret is present when it holds something other than whitespace (§A4.1a guard 1). */
export function present(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** One catalogue entry as served: its §7.1 steps in order, ending with the handler. */
export interface RouteDef {
  readonly id: ApiId;
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly steps: readonly Step[];
}

/** 08 §7.1: bodyLimit 64 KB. */
export const BODY_LIMIT_BYTES = 64 * 1024;
/** The rate limits are per minute (§7.1, §A4.1), so a refused request may retry after one. */
const RETRY_AFTER_S = '60';

export const SESSION_COOKIE = 'pms_sid';
/** `__Host-` prefix: Secure, Path=/ and no Domain (§8.1), enforced by Hono's helper. */
export const HOST_COOKIE = { prefix: 'host', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' } as const;

/**
 * `__Host-pms_ui`: the shape of the signed-in person's pages, for the first paint, which draws the page's skeleton before the session read
 * has answered (docs/dev/workspace-ui.md). It holds the capabilities (names of what the person may open) and whether an admin is viewing as
 * them (and when that viewing ends), and nothing else: no name, address or id. Readable by the page, because the page reads it before its first render. A hint for the
 * drawing only: every server check reads the session, never this.
 */
export const UI_HINT_COOKIE = 'pms_ui';
const UI_HINT = { ...HOST_COOKIE, httpOnly: false } as const;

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
  if (e.code === 'SESSION_ENDED') clearSessionCookie(c);
  return c.json(toErrorBody(e, c.var.rid), e.status as 400);
}

/**
 * A secret this deploy generates (§12.1: 32 random bytes) and the route needs. A missing or short value is a deployment
 * fault: the route refuses, it never runs without it. The OAuth client secret is not one of these: the provider issues
 * it at a length of its own choosing, so the sign-in routes only ask that it is present.
 */
export function secret(c: AppContext, name: 'SESSION_PEPPER' | 'COOKIE_KEY' | 'PERSONA_ACCESS_CODE'): string {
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

type Limiter = 'RL_API' | 'RL_SENSITIVE' | 'RL_SIGNIN' | 'RL_WEBHOOK';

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

/** The session cookie's value when it is shaped like a session id; anything else is no session. */
export function sessionCookie(c: AppContext): string | undefined {
  const sid = getCookie(c, SESSION_COOKIE, 'host');
  return isSessionId(sid) ? sid : undefined;
}

/**
 * The per-session limiter key (§7.1): a digest of the cookie, so the id itself never leaves the Worker. A request
 * without one is keyed by its address; the session step refuses it next, before any query.
 */
export async function sessionKey(c: AppContext): Promise<string> {
  const sid = sessionCookie(c);
  return sid === undefined ? `ip:${clientIp(c) ?? 'unknown'}` : `s:${(await sha256Hex(sid)).slice(0, 32)}`;
}

/** The sign-in limit's key (§A4.1): the client's address, used for the count and never stored. */
export function addressKey(c: AppContext): string {
  return `ip:${clientIp(c) ?? 'unknown'}`;
}

/**
 * View-only (API-347): while an admin views as someone, every request that is not a GET or HEAD is refused, whatever the
 * route, except these two: ending the viewing (API-348) and signing out (API-003). Checked once, here, where the
 * principal is loaded, so no route and no module can forget it.
 */
export const VIEW_ONLY_WRITE_ROUTES: ReadonlySet<string> = new Set(['API-003', 'API-348']);

/**
 * The only routes served while viewing as someone: the session (API-005), sign-out and the workspace (API-200 to
 * API-369, My team included, and the pilot's API-370 to API-414: only the pilot site serves those, pilot branch; the org
 * tree's, Keka's and the email settings' are admin-only, so they refuse a viewed non-admin by their own check; the inbox's
 * reads never write, and its writes are refused while viewing by the view-only rule). The older check-in routes (My
 * tasks and the rest) predate view-as and answer NOT_FOUND, as if they were not there. An allow-list, so a route added
 * later is off while viewing until someone decides it is safe.
 */
export const VIEW_AS_ROUTES = /^API-(003|005|2\d\d|3\d\d|40\d|41[0-4])$/;

/** The refusal for a request made while viewing as someone, or null when the route is served. */
function viewAsRefusal(c: AppContext): AppError | null {
  const id = (c.var.route ?? '').split(' ')[0] ?? '';
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    return VIEW_ONLY_WRITE_ROUTES.has(id) ? null : new AppError('FORBIDDEN', { reason: 'view_only', details: { guard: 'view_only' } });
  }
  return VIEW_AS_ROUTES.test(id) ? null : new AppError('NOT_FOUND', { reason: 'view_as_route_off' });
}

/** The session step (§7.1, §8.3): 401 without a usable session, otherwise the principal for the handler. */
export const requireSession: Step = async (c, next) => {
  const sid = sessionCookie(c);
  if (sid === undefined) throw new AppError('UNAUTHENTICATED', { reason: 'no_session' });
  const hash = await sessionIdHash(sid, secret(c, 'SESSION_PEPPER'));
  // The one place a principal is loaded. While an admin views as someone, it IS that person (modules/access).
  const p = await loadPrincipal(c.env.DB, hash, c.var.now, c.var.budget);
  c.set('principal', p);
  const refusal = p.viewAs === undefined ? null : viewAsRefusal(c);
  if (refusal !== null) {
    if (c.req.path.startsWith(API_PREFIX)) c.header(IDLE_REMAINING_HEADER, String(idleSecondsLeft(p.idleEndsAt, Date.now())));
    throw refusal;
  }
  await next();
  // Set once the route has answered, errors included: a later step's failure is caught at its own step, so this
  // still runs, and the count is taken as the answer leaves.
  if (c.req.path.startsWith(API_PREFIX)) c.header(IDLE_REMAINING_HEADER, String(idleSecondsLeft(p.idleEndsAt, Date.now())));
};

/**
 * On every `/api/v1` answer made with a live session: the whole seconds left before the session's idle end, as the
 * answer is made (§8.3; 09 §4.1's idle warning, UX-12). Any request that reaches a live session is activity, but the
 * server records it at most every 5 minutes (AZ-14), so this is the server's own deadline, not the full idle limit.
 * The shell sets its timer from it, so it never needs to poll. Absent when there is no live session (401, and a 429
 * before the session step), and on paths no route claims.
 */
export const IDLE_REMAINING_HEADER = 'X-PMS-Idle-Remaining';
const API_PREFIX = '/api/v1/';

/** Whole seconds from `nowMs` to `idleEndsAt`, never below zero. */
export function idleSecondsLeft(idleEndsAt: IsoInstant, nowMs: number): number {
  return Math.max(0, Math.floor((Date.parse(idleEndsAt) - nowMs) / 1000));
}

/** The principal the session step set. A route that reads it without that step is a bug. */
export function principal(c: AppContext): SessionPrincipal {
  const p = c.var.principal;
  if (p === undefined) throw new AppError('INTERNAL', { reason: 'principal_missing' });
  return p;
}

/** The request's origin for its audit events (AZ-13): the request id, the address prefix and the user-agent hash. */
export async function origin(c: AppContext): Promise<RequestOrigin> {
  return { requestId: c.var.rid, ipPrefix: ipPrefix(clientIp(c)), uaHash: await uaHash(c.req.header('user-agent')) };
}

/** Sets `__Host-pms_sid` (§8.1): no Max-Age, so it lasts until sign-out or the server ends the session. */
export function setSessionCookie(c: AppContext, sid: string): void {
  setCookie(c, SESSION_COOKIE, sid, HOST_COOKIE);
}

export function clearSessionCookie(c: AppContext): void {
  deleteCookie(c, SESSION_COOKIE, HOST_COOKIE);
  clearUiHint(c);
}

/** Writes the page-shape hint from a session answer (API-005 does it on every read, so it follows a change of role). */
export function setUiHint(c: AppContext, session: Pick<Session, 'capabilities' | 'viewingAs'>): void {
  // `x`: when the viewing ends, so a first paint after it has run out draws no bar that would then go (the page skips an expired one)
  const viewing = session.viewingAs ?? undefined;
  setCookie(c, UI_HINT_COOKIE, JSON.stringify({ c: session.capabilities, v: viewing !== undefined, ...(viewing === undefined ? {} : { x: viewing.expiresAt }) }), UI_HINT);
}

export function clearUiHint(c: AppContext): void {
  deleteCookie(c, UI_HINT_COOKIE, UI_HINT);
}

/**
 * The hint for a session that has just been created, so the first page after sign-in can draw its own shape. A hint is never worth a failed
 * sign-in: if it cannot be read, the page draws without it and the session read sets it.
 */
export async function setUiHintFor(c: AppContext, idHash: string): Promise<void> {
  try {
    const p = await loadPrincipal(c.env.DB, idHash, c.var.now, c.var.budget);
    setUiHint(c, await sessionView(c.env.DB, p, c.var.now, c.var.budget));
  } catch {
    clearUiHint(c);
  }
}
