// Google's adapter against a stand-in for Google's two endpoints (08 §8.2): what the browser is sent with, what the
// exchange posts, and which ID tokens verify. The tokens are signed here with throwaway keys; nothing leaves the test.
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { GOOGLE_KEYS_URL, GOOGLE_TOKEN_URL, googleAuthorizationUrl, googleClaims, googleIdentity } from './google.ts';
import type { AuthorizationRequest, IdentityConfig } from './identity.ts';

const cfg: IdentityConfig = {
  clientId: 'client-1.apps.synthetic.example',
  // the shape and length the provider issues (35 characters), made here and never written down
  clientSecret: `GOCSPX-${crypto.randomUUID().replaceAll('-', '').slice(0, 28)}`,
  redirectUri: 'https://pms.test/auth/callback',
  hostedDomains: ['synthetic.example'],
};
const request: AuthorizationRequest = { state: 's'.repeat(43), nonce: 'n'.repeat(43), codeChallenge: 'c'.repeat(43), mode: 'login' };

interface Signer {
  readonly kid: string;
  readonly jwk: JWK;
  sign(claims: Record<string, unknown>, header?: Record<string, unknown>): Promise<string>;
}

async function signer(kid: string): Promise<Signer> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' };
  return { kid, jwk, sign: (claims, header = {}) => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid, ...header }).sign(privateKey) };
}

let first: Signer;
let second: Signer;
beforeAll(async () => {
  [first, second] = await Promise.all([signer('key-1'), signer('key-2')]);
});

const nowS = () => Math.floor(Date.now() / 1000);
const good = (more: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: cfg.clientId,
  azp: cfg.clientId,
  sub: '110000000000000000001',
  email: 'Tech.Engineer.A@synthetic.example',
  email_verified: true,
  hd: 'synthetic.example',
  nonce: request.nonce,
  name: 'Tech Engineer A',
  iat: nowS(),
  exp: nowS() + 3600,
  ...more,
});

/** Google's token and key endpoints: what they were sent, and what they answer. */
function google(options: { keys?: () => JWK[]; token?: () => Response; clock?: () => number } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  let idToken = '';
  const idp = googleIdentity({
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    fetcher: async (url, init) => {
      calls.push({ url: url.toString(), init });
      if (url.toString() === GOOGLE_KEYS_URL) {
        return new Response(JSON.stringify({ keys: options.keys?.() ?? [first.jwk] }), { headers: { 'Cache-Control': 'public, max-age=3600' } });
      }
      return options.token?.() ?? new Response(JSON.stringify({ access_token: 'unused', id_token: idToken, token_type: 'Bearer' }));
    },
  });
  const budget = new Budget(REQUEST_LIMITS);
  return {
    calls,
    budget,
    exchange: (token: string) => {
      idToken = token;
      return idp.exchange('the-code', 'the-verifier', cfg, budget);
    },
  };
}

describe('the authorization request', () => {
  it('is the code flow with PKCE S256, state, nonce, the scopes, the account chooser and the domain hint', () => {
    const url = new URL(googleAuthorizationUrl(request, cfg));
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
      hd: 'synthetic.example',
    });
  });

  it('hints at any work account when several domains are allowed, and asks for a recent sign-in on step-up', () => {
    const many = new URL(googleAuthorizationUrl(request, { ...cfg, hostedDomains: ['synthetic.example', 'other.test'] }));
    expect(many.searchParams.get('hd')).toBe('*');
    expect(many.searchParams.has('max_age')).toBe(false);
    const stepUp = new URL(googleAuthorizationUrl({ ...request, mode: 'step_up' }, cfg));
    expect(stepUp.searchParams.get('max_age')).toBe('43200');
  });
});

describe('the exchange', () => {
  it('posts the code, the verifier and the client secret to the token endpoint, and verifies the token against the keys', async () => {
    const g = google();
    const claims = await g.exchange(await first.sign(good()));
    expect(claims).toEqual({
      sub: '110000000000000000001',
      email: 'Tech.Engineer.A@synthetic.example',
      emailVerified: true,
      hd: 'synthetic.example',
      nonce: request.nonce,
      iat: expect.any(Number) as number,
      authTime: null,
      amr: null,
      name: 'Tech Engineer A',
    });
    expect(g.calls.map((c) => c.url)).toEqual([GOOGLE_TOKEN_URL, GOOGLE_KEYS_URL]);
    const token = g.calls[0];
    expect(token?.init.method).toBe('POST');
    expect(token?.init.redirect).toBe('manual');
    expect(Object.fromEntries(new URLSearchParams(String(token?.init.body)))).toEqual({
      grant_type: 'authorization_code',
      code: 'the-code',
      code_verifier: 'the-verifier',
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
    });
    expect(g.budget.usage().sr).toBe(2);
  });

  it('keeps the keys for the isolate: a second sign-in fetches none', async () => {
    const g = google();
    await g.exchange(await first.sign(good()));
    expect(await g.exchange(await first.sign(good({ sub: 'another' })))).toMatchObject({ sub: 'another' });
    expect(g.calls.filter((c) => c.url === GOOGLE_KEYS_URL)).toHaveLength(1);
  });

  it('carries auth_time and amr when the token has them, and the bare issuer form', async () => {
    const g = google();
    const authTime = nowS() - 60;
    const claims = await g.exchange(await first.sign(good({ iss: 'accounts.google.com', auth_time: authTime, amr: ['pwd', 'mfa'], email_verified: 'true' })));
    expect(claims).toMatchObject({ authTime, amr: ['pwd', 'mfa'], emailVerified: true });
  });

  it.each([
    ['another issuer', { iss: 'https://accounts.elsewhere.test' }],
    ['another audience', { aud: 'another-client' }],
    ['another authorized party', { azp: 'another-client' }],
    ['an expired token', { iat: nowS() - 7200, exp: nowS() - 3600 }],
    ['a token issued too long ago', { iat: nowS() - 1200 }],
    ['no subject', { sub: undefined }],
    ['no address', { email: undefined }],
  ])('refuses %s', async (_what, more) => {
    const g = google();
    expect(await g.exchange(await first.sign(good(more)))).toBeNull();
  });

  it('refuses a token signed by a key Google does not publish, after one more look at the keys', async () => {
    let now = Date.parse('2026-12-09T06:00:00.000Z');
    const g = google({ clock: () => now });
    expect(await g.exchange(await first.sign(good()))).not.toBeNull();
    // Within a minute of the last fetch an unknown key costs no second fetch; later it costs exactly one.
    expect(await g.exchange(await second.sign(good()))).toBeNull();
    expect(g.calls.filter((c) => c.url === GOOGLE_KEYS_URL)).toHaveLength(1);
    now += 61_000;
    expect(await g.exchange(await second.sign(good()))).toBeNull();
    expect(g.calls.filter((c) => c.url === GOOGLE_KEYS_URL)).toHaveLength(2);
  });

  it('accepts a token signed with a rotated key by fetching the keys again', async () => {
    let now = Date.parse('2026-12-09T06:00:00.000Z');
    let published = [first.jwk];
    const g = google({ clock: () => now, keys: () => published });
    await g.exchange(await first.sign(good()));
    published = [second.jwk];
    now += 120_000;
    expect(await g.exchange(await second.sign(good()))).toMatchObject({ sub: '110000000000000000001' });
  });

  it('refuses an unsigned token and one signed with a shared secret', async () => {
    const g = google();
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    expect(await g.exchange(`${b64({ alg: 'none' })}.${b64(good())}.`)).toBeNull();
    const hs = await new SignJWT(good()).setProtectedHeader({ alg: 'HS256', kid: 'key-1' }).sign(new TextEncoder().encode(cfg.clientSecret));
    expect(await g.exchange(hs)).toBeNull();
  });

  it("answers null when Google refuses the code, and when its answer has no ID token", async () => {
    const refused = google({ token: () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }) });
    expect(await refused.exchange('unused')).toBeNull();
    expect(refused.calls.map((c) => c.url)).toEqual([GOOGLE_TOKEN_URL]);
    const empty = google({ token: () => new Response(JSON.stringify({ access_token: 'unused' })) });
    expect(await empty.exchange('unused')).toBeNull();
  });

  it('is UPSTREAM_UNAVAILABLE when the token endpoint or the keys fail', async () => {
    const down = google({ token: () => new Response('', { status: 503 }) });
    await expect(down.exchange('unused')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE', reason: 'google_token_status_503' });
    const noKeys = googleIdentity({
      fetcher: async (url) =>
        url.toString() === GOOGLE_KEYS_URL ? new Response('', { status: 500 }) : new Response(JSON.stringify({ id_token: await first.sign(good()) })),
    });
    await expect(noKeys.exchange('c', 'v', cfg, new Budget(REQUEST_LIMITS))).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE', reason: 'google_keys_status_500' });
    const unreachable = googleIdentity({
      fetcher: async () => {
        throw new TypeError('network');
      },
    });
    await expect(unreachable.exchange('c', 'v', cfg, new Budget(REQUEST_LIMITS))).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });
});

describe('the claims', () => {
  it('never turns a missing amr into an empty list (AZ-27)', () => {
    expect(googleClaims(good(), cfg.clientId)?.amr).toBeNull();
    expect(googleClaims(good({ amr: 'pwd' }), cfg.clientId)?.amr).toBeNull();
    expect(googleClaims(good({ amr: [] }), cfg.clientId)?.amr).toEqual([]);
  });

  it('reads an unverified address and a personal account as they are, for the flow to refuse', () => {
    expect(googleClaims(good({ email_verified: false, hd: undefined }), cfg.clientId)).toMatchObject({ emailVerified: false, hd: null });
  });
});
