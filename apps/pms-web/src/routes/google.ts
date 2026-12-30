// Google sign-in, API-001 and API-002 (08 §8.1, §8.2, §8.4, §A4.1; AZ-06 to AZ-13, AZ-26), through the identity-provider
// port: routes.ts registers them only with an adapter. Both are browser navigations, so a sign-in ends in a redirect,
// to the return path with a session or to SCR-01's outcome page (`/no-access?reason=…`), never in a JSON body.
// Nothing reaches D1 before the sign-in limit, the sealed state and a valid ID token pass (AZ-13): until then a
// failure is a log line (AZ-102).
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  AUTH_STATE_MS,
  type AuthMode,
  bootstrapAdmins,
  claimsRefusal,
  codeMatches,
  cookieKey,
  ensureBootstrapAdmin,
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
  setUiHintFor,
  type Step,
} from '../http';

/** Where a sign-in without a return path lands: Home, the workspace's dashboard (the SPA's SITE_HOME). */
export const HOME_PATH = '/home';
/** `__Host-pms_auth` (§8.1). */
const AUTH_COOKIE = 'pms_auth';
const CALLBACK_PATH = '/auth/callback';

/** Whether this deploy holds what Google's sign-in needs: its client id and client secret (§12.1). */
export function googleConfigured(env: Partial<Bindings>): boolean {
  return present(env.OIDC_CLIENT_ID) && present(env.OIDC_CLIENT_SECRET);
}

/** §12.1's 32 random bytes as `cookieKey` reads them: base64url or standard base64, padded or not. */
const KEY_32 = /^[A-Za-z0-9_-]{43}$/;
function isKey32(raw: string): boolean {
  return KEY_32.test(raw.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
}

/**
 * What stops this deploy from serving Google's sign-in, by binding name; empty when it can. The build wires the
 * provider only then (app.ts), so API-001 and API-002 exist exactly where a sign-in can finish: a deploy still waiting
 * for its OAuth client, or with a secret of the wrong shape, answers them as any unknown path and SCR-01 says sign-in
 * isn't set up. It can't tell a wrong client secret or an unregistered redirect address: only a sign-in shows those.
 */
export function googleFaults(env: Partial<Bindings>): string[] {
  const faults: string[] = [];
  if (!present(env.OIDC_CLIENT_ID)) faults.push('OIDC_CLIENT_ID');
  if (!present(env.OIDC_CLIENT_SECRET)) faults.push('OIDC_CLIENT_SECRET');
  if (!present(env.COOKIE_KEY) || !isKey32(env.COOKIE_KEY)) faults.push('COOKIE_KEY');
  if (!present(env.SESSION_PEPPER) || env.SESSION_PEPPER.trim().length < 32) faults.push('SESSION_PEPPER');
  if (typeof env.APP_ORIGIN !== 'string' || !URL.canParse(env.APP_ORIGIN)) faults.push('APP_ORIGIN');
  if (typeof env.ALLOWED_HD !== 'string' || !env.ALLOWED_HD.split(',').some((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.trim()))) faults.push('ALLOWED_HD');
  if (env.RL_SIGNIN === undefined) faults.push('RL_SIGNIN');
  return faults;
}

/**
 * API-167 *(proposal: the id, the path and the body; the contract belongs in contracts' auth.ts)*: what SCR-01 may
 * offer, so it never shows a button that leads to an error page. Public and constant for a build: no session, no
 * query, nothing about any person.
 */
export const SIGN_IN_OPTIONS_PATH = '/auth/options';
export function signInOptionsRoute(google: boolean): RouteDef {
  return { id: 'API-167', method: 'GET', path: SIGN_IN_OPTIONS_PATH, steps: [async (c) => c.json({ google })] };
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
    claims = await identity.exchange(q.data.code, st.verifier, cfg, c.var.budget);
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
      // The deploy's bootstrap admins, and nobody else, exist from their first verified sign-in: an empty database
      // has no other way to its first person. The token's address is verified and in an allowed domain by now.
      const address = claims.email.toLowerCase();
      if (bootstrapAdmins(c.env.BOOTSTRAP_ADMIN_EMAIL).includes(address) && cfg.hostedDomains.includes(address.slice(address.lastIndexOf('@') + 1))) {
        await ensureBootstrapAdmin(c.env.DB, claims, { now: c.var.now, request: ctx.origin }, c.var.budget);
      }
      result = await googleSignIn(c.env.DB, claims, ctx, c.var.budget, cfg.hostedDomains);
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
  await setUiHintFor(c, ctx.sessionIdHash);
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
