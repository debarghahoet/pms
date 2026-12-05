// Test only, Node-safe: fakes for the bindings pms-web reads, with nothing from the Workers test runtime, so route
// tests run in Node without D1. Secrets are made at run time and never written anywhere (14 §4).
import { b64url } from '@pms/platform/crypto';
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
}

/** Bindings with fake limiters and fresh secrets; `more` overrides any of them. */
export function testEnv(db: D1Database, more: Partial<Bindings> = {}): TestEnv {
  return {
    DB: db,
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) } as unknown as Fetcher,
    RL_API: fakeLimiter(),
    RL_SENSITIVE: fakeLimiter(),
    RL_SIGNIN: fakeLimiter(),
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
