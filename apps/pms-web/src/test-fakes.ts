// Test only, Node-safe: fakes for the bindings pms-web reads and for the identity provider, with nothing from the
// Workers test runtime, so route tests run in Node without D1. Secrets are made at run time and never written
// anywhere (14 §4).
import type { AuthorizationRequest, IdentityClaims, IdentityProvider } from '@pms/access';
import { b64url } from '@pms/platform/crypto';
import { AppError } from '@pms/platform/errors';
import type { Bindings } from './http';

/** A fresh secret, as §12.1's are made: 32 random bytes, base64url. */
export function randomSecret(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export interface FakeLimiter extends RateLimit {
  readonly keys: string[];
  allow: boolean;
}

export function fakeLimiter(allow = true): FakeLimiter {
  const keys: string[] = [];
  const limiter = {
    keys,
    allow,
    limit: async ({ key }: RateLimitOptions) => {
      keys.push(key);
      return { success: limiter.allow };
    },
  };
  return limiter;
}

/** A D1 that counts every use and fails it: for paths that must not reach the database at all (AZ-13). */
export function tripwireDb(): D1Database & { readonly uses: string[] } {
  const uses: string[] = [];
  const trip = (what: string) => () => {
    uses.push(what);
    throw new Error(`D1 reached: ${what}`);
  };
  return { uses, prepare: trip('prepare'), batch: trip('batch'), exec: trip('exec'), dump: trip('dump'), withSession: trip('withSession') } as unknown as D1Database & {
    readonly uses: string[];
  };
}

export const ORIGIN = 'https://pms.test';

export interface TestEnv extends Bindings {
  RL_API: FakeLimiter;
  RL_SENSITIVE: FakeLimiter;
  RL_SIGNIN: FakeLimiter;
  RL_WEBHOOK: FakeLimiter;
}

/** Bindings with fake limiters and fresh secrets; `more` overrides any of them. */
export function testEnv(db: D1Database, more: Partial<Bindings> = {}): TestEnv {
  return {
    DB: db,
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) } as unknown as Fetcher,
    RL_API: fakeLimiter(),
    RL_SENSITIVE: fakeLimiter(),
    RL_SIGNIN: fakeLimiter(),
    RL_WEBHOOK: fakeLimiter(),
    APP_ORIGIN: ORIGIN,
    ALLOWED_HD: 'example.test',
    ENVIRONMENT: 'production',
    SESSION_PEPPER: randomSecret(),
    COOKIE_KEY: randomSecret(),
    ...more,
  } as TestEnv;
}

/** Headers of a same-origin request from the SPA (§7.1's CSRF), from one synthetic address. */
export function spa(sid?: string): Record<string, string> {
  return {
    'X-PMS-Request': '1',
    'Sec-Fetch-Site': 'same-origin',
    'CF-Connecting-IP': '192.0.2.10',
    'User-Agent': 'synthetic-test-agent',
    ...(sid === undefined ? {} : { Cookie: `__Host-pms_sid=${sid}` }),
  };
}

/** The session cookie a response sets, if any. */
export function cookieOf(res: Response): string | undefined {
  const set = res.headers.get('set-cookie') ?? '';
  return /__Host-pms_sid=([^;]*)/.exec(set)?.[1];
}

/** The pre-auth cookie a response sets, if any (§8.1). */
export function authCookieOf(res: Response): string | undefined {
  const set = res.headers.get('set-cookie') ?? '';
  return /__Host-pms_auth=([^;]*)/.exec(set)?.[1];
}

export const FAKE_IDP = 'https://idp.test';

/** A sign-in at the fake provider: who signs in, and anything else the token should say. */
export type FakeSignIn = Pick<IdentityClaims, 'sub' | 'email'> & Partial<IdentityClaims>;

export interface FakeIdentity extends IdentityProvider {
  /** Every authorization request the provider was sent, in order. */
  readonly requests: AuthorizationRequest[];
  /** A sign-in at the provider for `request` (the latest by default): a one-time code bound to its challenge and nonce. */
  issue(who: FakeSignIn, request?: AuthorizationRequest): string;
  /** When set, the token endpoint can't be reached. */
  unavailable: boolean;
}

async function s256(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/**
 * The identity provider as the flow depends on it, and strict where Google is: a code works once, only with the
 * verifier whose S256 challenge it was issued for, and only with the client secret; the token echoes the request's
 * nonce. Its own S256 is independent of the code under test.
 */
export function fakeIdentity(): FakeIdentity {
  const requests: AuthorizationRequest[] = [];
  const codes = new Map<string, { readonly request: AuthorizationRequest; readonly who: FakeSignIn }>();
  const idp: FakeIdentity = {
    requests,
    unavailable: false,
    authorizationUrl(req, cfg) {
      requests.push(req);
      const q = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        state: req.state,
        nonce: req.nonce,
        code_challenge: req.codeChallenge,
        code_challenge_method: 'S256',
        mode: req.mode,
      });
      return `${FAKE_IDP}/authorize?${q.toString()}`;
    },
    async exchange(code, verifier, cfg) {
      if (idp.unavailable) throw new AppError('UPSTREAM_UNAVAILABLE', { reason: 'fake_idp_unavailable' });
      const issued = codes.get(code);
      codes.delete(code);
      if (issued === undefined || cfg.clientSecret.trim() === '') return null;
      if ((await s256(verifier)) !== issued.request.codeChallenge) return null;
      return {
        emailVerified: true,
        hd: cfg.hostedDomains[0] ?? null,
        nonce: issued.request.nonce,
        iat: Math.floor(Date.now() / 1000),
        // As Google's tokens are: no `auth_time` without `max_age`, no `amr`, and a name only when a test gives one.
        authTime: null,
        amr: null,
        name: null,
        ...issued.who,
      };
    },
    issue(who, request = requests.at(-1)) {
      if (request === undefined) throw new Error('no authorization request to sign in for');
      const code = randomSecret();
      codes.set(code, { request, who });
      return code;
    },
  };
  return idp;
}
