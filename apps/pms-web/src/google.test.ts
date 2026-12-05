// API-001 and API-002 up to a valid ID token (08 §8.1, §8.2, §8.4; AZ-06, AZ-13, TM-29): starting a sign-in, and
// every way a callback fails before the token passes, end without reaching D1. Runs in Node against a database that
// fails any use, with the fake identity provider. Every value is made at run time.
import { describe, expect, it } from 'vitest';
import { cookieKey, newAuthRequest, newSessionId, personaDirectory, sealAuthState, sessionIdHash } from '@pms/access';
import { ApiErrorBody } from '@pms/contracts/api';
import { addMs, nowUtc } from '@pms/platform/time';
import { createApp } from './app';
import type { Bindings } from './http';
import { authCookieOf, cookieOf, FAKE_IDP, fakeIdentity, type FakeSignIn, randomSecret, spa, testEnv, tripwireDb } from './test-fakes';

function build(more: Partial<Bindings> = {}) {
  const db = tripwireDb();
  const idp = fakeIdentity();
  const env = testEnv(db, { OIDC_CLIENT_ID: 'test-client', OIDC_CLIENT_SECRET: randomSecret(), ...more });
  const app = createApp(env, { personas: personaDirectory([]), identity: idp });
  const get = async (path: string, cookies: string[] = []): Promise<Response> =>
    app.request(`https://pms.test${path}`, { headers: { ...spa(), ...(cookies.length > 0 ? { Cookie: cookies.join('; ') } : {}) } }, env);
  return { db, idp, env, get };
}
type Built = ReturnType<typeof build>;

const WHO: FakeSignIn = { sub: 'synthetic-sub', email: 'synthetic@' };
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** API-001, and what the browser brings back to the callback: the sealed cookie and the request's state. */
async function begin(t: Built) {
  const res = await t.get('/auth/login');
  const request = t.idp.requests.at(-1);
  if (request === undefined) throw new Error('API-001 sent no authorization request');
  return { res, cookie: authCookieOf(res) ?? '', request };
}

function callback(t: Built, query: Record<string, string>, cookie?: string, sid?: string): Promise<Response> {
  const cookies = [...(cookie === undefined ? [] : [`__Host-pms_auth=${cookie}`]), ...(sid === undefined ? [] : [`__Host-pms_sid=${sid}`])];
  return t.get(`/auth/callback?${new URLSearchParams(query).toString()}`, cookies);
}

/** A sealed state made directly, as API-001 or API-004 would have made it at `at`. */
async function sealed(t: Built, mode: 'login' | 'step_up', sidHash: string | null, at = nowUtc()) {
  const { state, request } = await newAuthRequest(mode, '/admin', sidHash, at);
  t.idp.requests.push(request);
  return { state, cookie: await sealAuthState(await cookieKey(t.env.COOKIE_KEY ?? ''), state) };
}

function expectOutcome(res: Response, outcome: string): void {
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe(`/no-access?reason=${outcome}`);
  expect(cookieOf(res)).toBeUndefined();
}

describe('API-001 GET /auth/login', () => {
  it('seals a fresh state in __Host-pms_auth for 10 minutes and sends the browser to the provider with S256', async () => {
    const t = build();
    const { res, cookie, request } = await begin(t);
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location') ?? '');
    expect(to.origin).toBe(FAKE_IDP);
    expect(Object.fromEntries(to.searchParams)).toEqual({
      client_id: 'test-client',
      redirect_uri: 'https://pms.test/auth/callback',
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
      mode: 'login',
    });
    const set = res.headers.get('set-cookie') ?? '';
    expect(set).toMatch(/^__Host-pms_auth=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+;/);
    for (const attribute of ['Max-Age=600', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']) expect(set).toContain(`; ${attribute}`);
    expect(set).not.toContain('Domain');
    for (const value of [request.state, request.nonce]) expect(cookie).not.toContain(value);
    expect(t.env.RL_SIGNIN.keys).toEqual(['ip:192.0.2.10']);
    expect(t.db.uses).toEqual([]);
  });

  it('refuses a return path off this site', async () => {
    const t = build();
    const res = await t.get('/auth/login?return=%2F%2Felsewhere.test');
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ fields: ['return'] });
    expect(t.idp.requests).toEqual([]);
  });

  it('refuses to start without the client secret: a configuration fault, not a sign-in', async () => {
    const t = build({ OIDC_CLIENT_SECRET: ' ' });
    expect((await t.get('/auth/login')).status).toBe(500);
    expect(t.idp.requests).toEqual([]);
  });
});

describe('API-002 GET /auth/callback before a valid ID token: an outcome page, the pre-auth cookie cleared, no D1', () => {
  const cases: [string, (t: Built) => Promise<Response>, string][] = [
    ['without the pre-auth cookie', async (t) => callback(t, { state: (await begin(t)).request.state, code: t.idp.issue(WHO) }), 'failed'],
    [
      'with the pre-auth cookie altered',
      async (t) => {
        const b = await begin(t);
        // The ciphertext's first character carries six bits of data (a last one may carry padding bits only).
        const [iv = '', body = ''] = b.cookie.split('.');
        const altered = `${iv}.${B64URL[B64URL.indexOf(body.charAt(0)) ^ 32] ?? ''}${body.slice(1)}`;
        return callback(t, { state: b.request.state, code: t.idp.issue(WHO) }, altered);
      },
      'failed',
    ],
    [
      'after the 10 minutes',
      async (t) => {
        const s = await sealed(t, 'login', null, addMs(nowUtc(), -10 * 60_000 - 1000));
        return callback(t, { state: s.state.state, code: t.idp.issue(WHO) }, s.cookie);
      },
      'failed',
    ],
    [
      'with another state',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: 'x'.repeat(43), code: t.idp.issue(WHO) }, b.cookie);
      },
      'failed',
    ],
    [
      "with the provider's error (the person cancelled)",
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, error: 'access_denied' }, b.cookie);
      },
      'failed',
    ],
    [
      'with both a code and an error',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: t.idp.issue(WHO), error: 'x' }, b.cookie);
      },
      'failed',
    ],
    [
      'with a code the provider never issued',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: randomSecret() }, b.cookie);
      },
      'failed',
    ],
    [
      "with a code issued for another sign-in (PKCE: the verifier doesn't match its challenge)",
      async (t) => {
        const first = await begin(t);
        const second = await begin(t);
        return callback(t, { state: second.request.state, code: t.idp.issue(WHO, first.request) }, second.cookie);
      },
      'failed',
    ],
    [
      'with a token for another nonce',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: t.idp.issue({ ...WHO, nonce: 'another' }) }, b.cookie);
      },
      'failed',
    ],
    [
      'when the provider cannot be reached',
      async (t) => {
        const b = await begin(t);
        t.idp.unavailable = true;
        return callback(t, { state: b.request.state, code: t.idp.issue(WHO) }, b.cookie);
      },
      'failed',
    ],
    [
      'with an unverified address',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: t.idp.issue({ ...WHO, emailVerified: false }) }, b.cookie);
      },
      'work_account',
    ],
    [
      'with a personal account (no hosted domain)',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: t.idp.issue({ ...WHO, hd: null }) }, b.cookie);
      },
      'work_account',
    ],
    [
      'with a hosted domain off the allow-list',
      async (t) => {
        const b = await begin(t);
        return callback(t, { state: b.request.state, code: t.idp.issue({ ...WHO, hd: 'other.test' }) }, b.cookie);
      },
      'work_account',
    ],
    [
      'for a step-up, without the session that asked',
      async (t) => {
        const s = await sealed(t, 'step_up', await sessionIdHash(newSessionId(), t.env.SESSION_PEPPER ?? ''));
        return callback(t, { state: s.state.state, code: t.idp.issue(WHO) }, s.cookie);
      },
      'failed',
    ],
    [
      'for a step-up, from another session',
      async (t) => {
        const s = await sealed(t, 'step_up', await sessionIdHash(newSessionId(), t.env.SESSION_PEPPER ?? ''));
        return callback(t, { state: s.state.state, code: t.idp.issue(WHO) }, s.cookie, newSessionId());
      },
      'failed',
    ],
  ];

  it.each(cases)('%s', async (_label, run, outcome) => {
    const t = build();
    const res = await run(t);
    expectOutcome(res, outcome);
    expect(res.headers.get('set-cookie')).toMatch(/^__Host-pms_auth=;.*Max-Age=0/);
    expect(t.db.uses).toEqual([]);
  });

  it('over the sign-in limit, both routes go to the "too many attempts" page (§A4.9), before anything else', async () => {
    const t = build();
    const b = await begin(t);
    t.env.RL_SIGNIN.allow = false;
    expectOutcome(await t.get('/auth/login'), 'too_many_attempts');
    expectOutcome(await callback(t, { state: b.request.state, code: t.idp.issue(WHO) }, b.cookie), 'too_many_attempts');
    expect(t.idp.requests).toHaveLength(1);
    expect(t.env.RL_SIGNIN.keys).toEqual(['ip:192.0.2.10', 'ip:192.0.2.10', 'ip:192.0.2.10']);
    expect(t.db.uses).toEqual([]);
  });
});
