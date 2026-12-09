// The sealed pre-auth state, PKCE and the claim checks (08 §8.1, §8.2, §8.4; AZ-06, AZ-26, AZ-27). Keys are made at
// run time; nothing here is a real secret.
import { describe, expect, it } from 'vitest';
import { b64url } from '@pms/platform/crypto';
import { isAppError } from '@pms/platform/errors';
import { addMs, type IsoInstant } from '@pms/platform/time';
import type { IdentityClaims } from './identity.ts';
import {
  AUTH_STATE_MS,
  type AuthState,
  claimsRefusal,
  cookieKey,
  mfaRefusal,
  newAuthRequest,
  openAuthState,
  pkceChallenge,
  sealAuthState,
  stepUpRefusal,
} from './oidc.ts';

const randomKey = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const NOW = '2026-12-05T06:00:00.000Z' as IsoInstant;
const secs = (at: IsoInstant) => Math.floor(Date.parse(at) / 1000);

function claims(more: Partial<IdentityClaims> = {}): IdentityClaims {
  return { sub: 'sub-1', email: 'x', emailVerified: true, hd: 'example.test', nonce: 'n', iat: secs(NOW), authTime: null, amr: null, name: null, ...more };
}

async function refusedKey(raw: string): Promise<string | null> {
  try {
    await cookieKey(raw);
    return null;
  } catch (e) {
    return isAppError(e) ? (e.reason ?? 'no reason') : 'not an AppError';
  }
}

describe('PKCE', () => {
  it("matches RFC 7636 Appendix B's S256 example", async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('makes a fresh state, nonce and verifier per request, and sends only the challenge', async () => {
    const a = await newAuthRequest('login', '/tasks', null, NOW);
    const b = await newAuthRequest('step_up', '/admin', 'f'.repeat(64), NOW);
    for (const s of [a.state, b.state]) for (const v of [s.state, s.nonce, s.verifier]) expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set([a.state.state, a.state.nonce, a.state.verifier, b.state.state]).size).toBe(4);
    expect(a.request).toEqual({ state: a.state.state, nonce: a.state.nonce, codeChallenge: await pkceChallenge(a.state.verifier), mode: 'login' });
    expect(JSON.stringify(a.request)).not.toContain(a.state.verifier);
    expect(a.state.exp).toBe(addMs(NOW, AUTH_STATE_MS));
    expect(b.state).toMatchObject({ mode: 'step_up', sidHash: 'f'.repeat(64), returnTo: '/admin' });
  });
});

describe('COOKIE_KEY', () => {
  it('takes 32 bytes as base64url or standard base64', async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    expect(await refusedKey(b64url(bytes))).toBeNull();
    expect(await refusedKey(btoa(String.fromCharCode(...bytes)))).toBeNull();
  });

  it.each([
    ['16 bytes', b64url(new Uint8Array(16))],
    ['33 bytes', b64url(new Uint8Array(33))],
    ['not base64', '!'.repeat(43)],
    ['empty', ''],
  ])('refuses %s as a configuration fault', async (_label, raw) => {
    expect(await refusedKey(raw)).toBe('secret_invalid:COOKIE_KEY');
  });
});

describe('the sealed pre-auth state (§8.1)', () => {
  const login = async (): Promise<AuthState> => (await newAuthRequest('login', '/goals?tab=mine', null, NOW)).state;

  it('opens what it sealed, and hides every value', async () => {
    const key = await cookieKey(randomKey());
    const s = await login();
    const sealed = await sealAuthState(key, s);
    expect(sealed).toMatch(/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    for (const v of [s.state, s.nonce, s.verifier, 'goals']) expect(sealed).not.toContain(v);
    expect(await openAuthState(key, sealed)).toEqual(s);
    expect(await sealAuthState(key, s)).not.toBe(sealed); // a fresh IV each time
  });

  it('opens nothing sealed under another key, altered, or not shaped as a seal', async () => {
    const key = await cookieKey(randomKey());
    const sealed = await sealAuthState(key, await login());
    const [iv = '', body = ''] = sealed.split('.');
    const flip = (s: string) => (s.startsWith('A') ? `B${s.slice(1)}` : `A${s.slice(1)}`);
    for (const bad of [`${flip(iv)}.${body}`, `${iv}.${flip(body)}`, `${iv}.${body}.x`, iv, '', 'a.b']) {
      expect(await openAuthState(key, bad)).toBeNull();
    }
    expect(await openAuthState(await cookieKey(randomKey()), sealed)).toBeNull();
  });

  it.each([
    ['a login carrying a session', { mode: 'login', sidHash: 'f'.repeat(64) }],
    ['a step-up without its session', { mode: 'step_up', sidHash: null }],
    ['another mode', { mode: 'admin' }],
    ['an off-site return', { returnTo: '//elsewhere.test/' }],
    ['a short verifier', { verifier: 'short' }],
    ['an expiry that is not an instant', { exp: 'soon' }],
  ])('refuses a well-sealed value with the wrong shape: %s', async (_label, change) => {
    const key = await cookieKey(randomKey());
    const odd = { ...(await login()), ...change } as unknown as AuthState;
    expect(await openAuthState(key, await sealAuthState(key, odd))).toBeNull();
  });
});

describe("the ID token's claims (§8.2, AZ-06, AZ-08)", () => {
  it.each([
    ['all good', {}, null],
    ['a hosted domain in another case', { hd: 'EXAMPLE.test' }, null],
    ['another nonce', { nonce: 'other' }, { outcome: 'failed', reason: 'nonce_mismatch' }],
    ['no nonce', { nonce: null }, { outcome: 'failed', reason: 'nonce_mismatch' }],
    ['an unverified address', { emailVerified: false }, { outcome: 'work_account', reason: 'email_unverified' }],
    ['no hosted domain (a personal account)', { hd: null }, { outcome: 'work_account', reason: 'hd_not_allowed' }],
    ['a hosted domain off the list', { hd: 'other.test' }, { outcome: 'work_account', reason: 'hd_not_allowed' }],
  ] as const)('%s', (_label, more, expected) => {
    expect(claimsRefusal(claims(more), 'n', ['example.test', 'second.test'])).toEqual(expected);
  });

  it.each([
    [null, true, null],
    [['pwd'], false, null],
    [['pwd'], true, 'mfa_missing'],
    [['pwd', 'mfa'], true, null],
  ] as const)('amr %j for a privileged=%s sign-in (AZ-27): %s', (amr, privileged, expected) => {
    expect(mfaRefusal(amr, privileged)).toBe(expected);
  });
});

describe("a step-up's freshness (AZ-26, AZ-27)", () => {
  const at = (ms: number) => secs(addMs(NOW, ms));
  it.each([
    ['issued now', {}, false, null],
    ['issued 2 minutes ago', { iat: at(-120_000) }, false, null],
    ['issued 121 seconds ago', { iat: at(-121_000) }, false, 'step_up_stale'],
    ['issued 59 seconds ahead (clock skew)', { iat: at(59_000) }, false, null],
    ['issued 61 seconds ahead', { iat: at(61_000) }, false, 'step_up_stale'],
    ['a 12-hour Google session, privileged', { authTime: at(-12 * 3600_000) }, true, null],
    ['an older Google session, privileged', { authTime: at(-12 * 3600_000 - 1000) }, true, 'auth_time_stale'],
    ['an older Google session, not privileged', { authTime: at(-13 * 3600_000) }, false, null],
    ['amr without mfa', { amr: ['pwd'] }, false, 'mfa_missing'],
    ['amr with mfa', { amr: ['mfa', 'hwk'] }, true, null],
  ] as const)('%s', (_label, more, privileged, expected) => {
    expect(stepUpRefusal(claims(more), NOW, privileged)).toBe(expected);
  });
});
