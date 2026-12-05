// Google sign-in, API-001 and API-002 (08 §8.1, §8.2, §8.4, §A4.1; AZ-06 to AZ-13, AZ-26), through the identity-provider
// port: routes.ts registers them only with an adapter. Both are browser navigations, so a sign-in ends in a redirect,
// to the return path with a session or to SCR-01's outcome page (`/no-access?reason=…`), never in a JSON body.
// Nothing reaches D1 before the sign-in limit, the sealed state and a valid ID token pass (AZ-13): until then a
// failure is a log line (AZ-102).
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  AUTH_STATE_MS,
  type AuthMode,
  claimsRefusal,
  codeMatches,
  cookieKey,
  googleSignIn,
  googleStepUp,
  type IdentityConfig,
  type IdentityProvider,
  loadPrincipal,
  newAuthRequest,
  newSessionId,
  openAuthState,
  sealAuthState,
  sessionIdHash,
} from '@pms/access';
import { CallbackQuery, LoginQuery, NO_ACCESS_PATH, type SignInOutcome } from '@pms/contracts/api';
import { AppError, isAppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import {
  addressKey,
  type AppContext,
  type Bindings,
  clearSessionCookie,
  HOST_COOKIE,
  origin,
  present,
  readQuery,
  type RouteDef,
  secret,
  sessionCookie,
  setSessionCookie,
  type Step,
} from '../http';

/** 09 §3: My tasks, where a sign-in without a return path lands. */
export const HOME_PATH = '/tasks';
/** `__Host-pms_auth` (§8.1). */
const AUTH_COOKIE = 'pms_auth';
const CALLBACK_PATH = '/auth/callback';

/** Whether this deploy holds what Google's sign-in needs: its client id and client secret (§12.1). */
export function googleConfigured(env: Partial<Bindings>): boolean {
  return present(env.OIDC_CLIENT_ID) && present(env.OIDC_CLIENT_SECRET);
}

/** The adapter's configuration from `env`. Anything missing is a deployment fault, never a quiet fallback. */
function identityConfig(c: AppContext): IdentityConfig {
  const { OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = c.env;
  if (!present(clientId) || !present(clientSecret)) throw new AppError('INTERNAL', { reason: 'config_missing:OIDC' });
  const hostedDomains = (c.env.ALLOWED_HD ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d !== '');
  if (hostedDomains.length === 0) throw new AppError('INTERNAL', { reason: 'config_missing:ALLOWED_HD' });
  if (!URL.canParse(c.env.APP_ORIGIN)) throw new AppError('INTERNAL', { reason: 'config_missing:APP_ORIGIN' });
  return { clientId, clientSecret, redirectUri: new URL(CALLBACK_PATH, c.env.APP_ORIGIN).toString(), hostedDomains };
}

/** SCR-01's page for how the sign-in ended; the reason goes to Workers Logs only. */
function outcomePage(c: AppContext, outcome: SignInOutcome, reason: string): Response {
  log.with({ rid: c.var.rid, route: c.var.route ?? 'unmatched' }).warn('auth.sign_in_ended', { outcome, reason });
  return c.redirect(`${NO_ACCESS_PATH}?${new URLSearchParams({ reason: outcome }).toString()}`, 302);
}

/** §A4.1 (T-046): RL_SIGNIN by address. Over it, these navigations go to "Too many sign-in attempts" (§A4.9). */
const signInLimit: Step = async (c, next) => {
  const limiter = c.env.RL_SIGNIN;
  if (limiter === undefined) throw new AppError('INTERNAL', { reason: 'binding_missing:RL_SIGNIN' });
  if (!(await limiter.limit({ key: addressKey(c) })).success) {
    c.set('code', 'RATE_LIMITED');
    return outcomePage(c, 'too_many_attempts', 'limit:RL_SIGNIN');
  }
  await next();
};

/**
 * Seals a fresh state, nonce and PKCE verifier into `__Host-pms_auth` for 10 minutes and sends the browser to the
 * identity provider (§8.1, §8.2). A step-up seals the asking session's hash as well (§8.4).
 */
export async function startSignIn(c: AppContext, identity: IdentityProvider, mode: AuthMode, returnTo: string, sidHash: string | null): Promise<Response> {
  const cfg = identityConfig(c);
  const key = await cookieKey(secret(c, 'COOKIE_KEY'));
  const { state, request } = await newAuthRequest(mode, returnTo, sidHash, c.var.now);
  setCookie(c, AUTH_COOKIE, await sealAuthState(key, state), { ...HOST_COOKIE, maxAge: AUTH_STATE_MS / 1000 });
  return c.redirect(identity.authorizationUrl(request, cfg), 302);
}

/** A failure after the token that still ends on an outcome page: the daily quota, or a race lost to another request. */
function endedBy(e: unknown): { readonly outcome: SignInOutcome; readonly sessionEnded: boolean } | null {
  if (!isAppError(e)) return null;
  if (e.code === 'QUOTA_EXHAUSTED') return { outcome: 'paused', sessionEnded: false };
  if (e.errorClass === 'conflict' || e.code === 'UNAUTHENTICATED') return { outcome: 'failed', sessionEnded: false };
  if (e.code === 'SESSION_ENDED') return { outcome: 'failed', sessionEnded: true };
  return null;
}

async function callback(c: AppContext, identity: IdentityProvider): Promise<Response> {
  // A pre-auth state serves one callback, however it ends (§8.1).
  deleteCookie(c, AUTH_COOKIE, HOST_COOKIE);
  const q = CallbackQuery.safeParse(c.req.query());
  if (!q.success) return outcomePage(c, 'failed', 'callback_query');
  const sealed = getCookie(c, AUTH_COOKIE, 'host');
  if (sealed === undefined) return outcomePage(c, 'failed', 'auth_cookie_missing');
  const st = await openAuthState(await cookieKey(secret(c, 'COOKIE_KEY')), sealed);
  if (st === null) return outcomePage(c, 'failed', 'auth_cookie_invalid');
  if (Date.parse(st.exp) <= Date.parse(c.var.now)) return outcomePage(c, 'failed', 'auth_cookie_expired');
  if (!(await codeMatches(q.data.state, st.state))) return outcomePage(c, 'failed', 'state_mismatch');
  // The person cancelled, or the provider refused: `error` instead of `code`.
  if (q.data.code === undefined) return outcomePage(c, 'failed', 'provider_error');
  const cfg = identityConfig(c);
  let claims;
  try {
    claims = await identity.exchange(q.data.code, st.verifier, cfg);
  } catch (e) {
    if (!isAppError(e) || e.code !== 'UPSTREAM_UNAVAILABLE') throw e;
    return outcomePage(c, 'failed', e.reason ?? 'exchange_unavailable');
  }
  if (claims === null) return outcomePage(c, 'failed', 'token_invalid');
  const bad = claimsRefusal(claims, st.nonce, cfg.hostedDomains);
  if (bad !== null) return outcomePage(c, bad.outcome, bad.reason);

  const pepper = secret(c, 'SESSION_PEPPER');
  // A step-up rotates the session that asked for it and no other (§8.4): the request must still carry it.
  let asking: string | null = null;
  if (st.mode === 'step_up') {
    const sid = sessionCookie(c);
    asking = sid === undefined ? null : await sessionIdHash(sid, pepper);
    if (asking === null || st.sidHash === null || !(await codeMatches(asking, st.sidHash))) return outcomePage(c, 'failed', 'step_up_other_session');
  }

  // A valid ID token: from here the sign-in reads and writes D1 (AZ-13).
  const sid = newSessionId();
  const ctx = { sessionIdHash: await sessionIdHash(sid, pepper), now: c.var.now, origin: await origin(c) };
  try {
    let result;
    if (asking === null) {
      result = await googleSignIn(c.env.DB, claims, ctx, c.var.budget);
    } else {
      const p = await loadPrincipal(c.env.DB, asking, c.var.now, c.var.budget);
      c.set('principal', p);
      result = await googleStepUp(c.env.DB, p, claims, ctx, c.var.budget);
    }
    if (!result.ok) return outcomePage(c, result.outcome, 'refused');
  } catch (e) {
    const ended = endedBy(e);
    if (ended === null) throw e;
    log.with({ rid: c.var.rid, route: c.var.route ?? 'unmatched' }).failure('auth.sign_in_ended', e);
    if (ended.sessionEnded) clearSessionCookie(c);
    return outcomePage(c, ended.outcome, 'error');
  }
  setSessionCookie(c, sid);
  return c.redirect(st.returnTo, 302);
}

export function googleRoutes(identity: IdentityProvider): readonly RouteDef[] {
  return [
    {
      id: 'API-001',
      method: 'GET',
      path: '/auth/login',
      steps: [signInLimit, async (c) => startSignIn(c, identity, 'login', readQuery(c, LoginQuery).return ?? HOME_PATH, null)],
    },
    { id: 'API-002', method: 'GET', path: CALLBACK_PATH, steps: [signInLimit, async (c) => callback(c, identity)] },
  ];
}
