// Google's side of the identity port (08 §8.2, §8.4; AZ-06, AZ-08): where the browser signs in, the authorization-code
// exchange, and the ID token's signature, issuer, audience and age. The two calls out go through platform/net's
// allow-list (WEB_EGRESS), so the endpoints are written here and never discovered. Google's signing keys are kept per
// isolate. Nothing here reads D1 (AZ-13).
import { createLocalJWKSet, errors, type JSONWebKeySet, jwtVerify } from 'jose';
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { createEgress, type Egress, type Fetcher, WEB_EGRESS } from '@pms/platform/net';
import type { Budget } from '@pms/platform/quota';
import type { AuthorizationRequest, IdentityClaims, IdentityConfig, IdentityProvider } from './identity.ts';
import { PRIVILEGED_AUTH_AGE_MS } from './oidc.ts';

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
/** Google signs ID tokens with either form of its issuer. */
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
export const GOOGLE_SCOPE = 'openid email profile';

/** §8.2: the clock skew allowed on the token's times, in seconds. */
const CLOCK_SKEW_S = 60;
/** A token older than the pre-auth state's 10 minutes can't belong to this sign-in. */
const MAX_TOKEN_AGE_S = 600;
/** How long the keys are kept when the answer names no lifetime, and the bounds on the lifetime it names. */
const KEYS_DEFAULT_MS = 3600_000;
const KEYS_MIN_MS = 300_000;
const KEYS_MAX_MS = 24 * 3600_000;
/** A token signed with a key the kept set lacks fetches the set again, but not more often than this. */
const KEYS_REFETCH_AFTER_MS = 60_000;

/**
 * The authorization request (§8.2): the code flow with PKCE S256, the state and nonce sealed in `__Host-pms_auth`,
 * `prompt=select_account` (AZ-06), and the hosted-domain hint, which is one domain or `*` for any work account. The
 * hint only filters the account chooser: the callback checks the token's `hd` itself (AZ-08). A step-up adds
 * `max_age`, a privileged person's 12 hours (AZ-27): the provider signs the person in again when its own session is
 * older, and puts `auth_time` in the token.
 */
export function googleAuthorizationUrl(req: AuthorizationRequest, cfg: IdentityConfig): string {
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    state: req.state,
    nonce: req.nonce,
    code_challenge: req.codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
    hd: cfg.hostedDomains.length === 1 ? (cfg.hostedDomains[0] ?? '*') : '*',
  });
  if (req.mode === 'step_up') q.set('max_age', String(PRIVILEGED_AUTH_AGE_MS / 1000));
  return `${GOOGLE_AUTHORIZE_URL}?${q.toString()}`;
}

type KeySet = ReturnType<typeof createLocalJWKSet>;
interface KeptKeys {
  readonly keys: KeySet;
  readonly fetchedAt: number;
  readonly until: number;
}

function lifetimeMs(cacheControl: string | null): number {
  const seconds = /(?:^|[,\s])max-age=(\d{1,9})/i.exec(cacheControl ?? '')?.[1];
  if (seconds === undefined) return KEYS_DEFAULT_MS;
  return Math.min(KEYS_MAX_MS, Math.max(KEYS_MIN_MS, Number(seconds) * 1000));
}

function unavailable(reason: string, cause?: unknown): AppError {
  return new AppError('UPSTREAM_UNAVAILABLE', { reason, ...(cause === undefined ? {} : { cause }) });
}

async function fetchKeys(egress: Egress, now: number): Promise<KeptKeys> {
  const res = await egress(GOOGLE_KEYS_URL, { method: 'GET', headers: { Accept: 'application/json' } });
  if (!res.ok) throw unavailable(`google_keys_status_${res.status}`);
  let keys: KeySet;
  try {
    keys = createLocalJWKSet((await res.json()) as JSONWebKeySet);
  } catch (e) {
    throw unavailable('google_keys_invalid', e);
  }
  return { keys, fetchedAt: now, until: now + lifetimeMs(res.headers.get('cache-control')) };
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function seconds(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** The claims sign-in uses, from a verified payload; null when it lacks what every Google ID token has. */
export function googleClaims(payload: Record<string, unknown>, clientId: string): IdentityClaims | null {
  const sub = text(payload.sub);
  const email = text(payload.email);
  const iat = seconds(payload.iat);
  if (sub === null || email === null || iat === null) return null;
  // With one audience `azp` is optional; when it is there it names this client.
  if (payload.azp !== undefined && payload.azp !== clientId) return null;
  const amr = payload.amr;
  return {
    sub,
    email,
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    hd: text(payload.hd),
    nonce: text(payload.nonce),
    iat,
    authTime: seconds(payload.auth_time),
    // An absent `amr` stays null: an empty list would read as "signed in without a second factor" (AZ-27).
    amr: Array.isArray(amr) && amr.every((m) => typeof m === 'string') ? (amr as string[]) : null,
    name: text(payload.name),
  };
}

export interface GoogleIdentityOptions {
  /** Tests bring their own; the Worker uses the runtime's fetch, behind the allow-list either way. */
  readonly fetcher?: Fetcher;
  readonly clock?: () => number;
}

/** Google as the identity provider. One per isolate: it keeps Google's signing keys between requests. */
export function googleIdentity(options: GoogleIdentityOptions = {}): IdentityProvider {
  const clock = options.clock ?? Date.now;
  let kept: KeptKeys | undefined;

  const egressFor = (budget: Budget) => createEgress(WEB_EGRESS, budget, options.fetcher);

  async function keysFor(egress: Egress, refetch: boolean): Promise<KeptKeys> {
    const now = clock();
    const fresh = kept !== undefined && now < kept.until;
    if (kept !== undefined && fresh && !(refetch && now - kept.fetchedAt >= KEYS_REFETCH_AFTER_MS)) return kept;
    try {
      kept = await fetchKeys(egress, now);
    } catch (e) {
      // Keys just past their lifetime still verify a token: better than refusing every sign-in while Google is slow.
      if (kept === undefined || refetch) throw e;
      log.failure('auth.google_keys_stale', e);
    }
    return kept;
  }

  async function verify(idToken: string, cfg: IdentityConfig, egress: Egress): Promise<IdentityClaims | null> {
    const check = async (set: KeptKeys) =>
      jwtVerify(idToken, set.keys, {
        issuer: GOOGLE_ISSUERS,
        audience: cfg.clientId,
        algorithms: ['RS256'],
        clockTolerance: CLOCK_SKEW_S,
        maxTokenAge: MAX_TOKEN_AGE_S,
        requiredClaims: ['exp', 'iat', 'sub'],
      });
    let set = await keysFor(egress, false);
    try {
      let verified;
      try {
        verified = await check(set);
      } catch (e) {
        if (!(e instanceof errors.JWKSNoMatchingKey)) throw e;
        // Google rotated its keys since they were fetched. Only a newer set is worth a second look.
        const again = await keysFor(egress, true);
        if (again === set) throw e;
        set = again;
        verified = await check(set);
      }
      return googleClaims(verified.payload, cfg.clientId);
    } catch (e) {
      if (!(e instanceof errors.JOSEError)) throw e;
      log.warn('auth.google_token_refused', { reason: e.code });
      return null;
    }
  }

  return {
    authorizationUrl: googleAuthorizationUrl,
    async exchange(code, verifier, cfg, budget) {
      const egress = egressFor(budget);
      const res = await egress(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: cfg.redirectUri,
        }).toString(),
      });
      if (res.status >= 500 || res.status === 429) throw unavailable(`google_token_status_${res.status}`);
      let body: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = await res.json();
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
      } catch {
        body = null;
      }
      if (!res.ok) {
        // Google's error code only (invalid_grant, invalid_client, redirect_uri_mismatch): it names no person.
        const why = typeof body?.error === 'string' && /^[a-z_]{1,40}$/.test(body.error) ? body.error : 'unknown';
        log.warn('auth.google_code_refused', { status: res.status, reason: why });
        return null;
      }
      const idToken = body?.id_token;
      if (typeof idToken !== 'string' || idToken === '') return null;
      return verify(idToken, cfg, egress);
    },
  };
}
