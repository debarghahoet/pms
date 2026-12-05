// The browser half of Google sign-in (08 §8.1, §8.2, §8.4; AZ-06, AZ-08, AZ-26, AZ-27): the pre-auth state sealed in
// `__Host-pms_auth`, PKCE, and the checks on an ID token's claims. WebCrypto only and no D1, so a callback that
// fails here has written nothing (AZ-13).
import { ReturnPath } from '@pms/contracts/api';
import { b64url, fromB64url } from '@pms/platform/crypto';
import { AppError } from '@pms/platform/errors';
import { token } from '@pms/platform/ids';
import { addMs, type IsoInstant, isIsoInstant } from '@pms/platform/time';
import type { AuthMode, AuthorizationRequest, IdentityClaims } from './identity.ts';

/** §8.1: the pre-auth cookie lives 10 minutes. */
export const AUTH_STATE_MS = 10 * 60_000;
/** AZ-26: a step-up's ID token was issued within the last 2 minutes. */
export const STEP_UP_TOKEN_MS = 2 * 60_000;
/** The clock skew allowed on `iat`, as §8.2's jwtVerify allows. */
const CLOCK_SKEW_MS = 60_000;
/** AZ-27: a privileged person's Google session lasts 12 hours at most, so an older `auth_time` is refused. */
export const PRIVILEGED_AUTH_AGE_MS = 12 * 3600_000;

const utf8 = new TextEncoder();
const KEY_BYTES = 32;
const IV_BYTES = 12;
/** Binds a sealed value to this cookie, so nothing sealed under COOKIE_KEY for another purpose opens as one. */
const AAD = utf8.encode('__Host-pms_auth.v1');
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;

/** What `__Host-pms_auth` carries from API-001 or API-004 to the callback (§8.1). */
export interface AuthState {
  readonly state: string;
  readonly nonce: string;
  readonly verifier: string;
  readonly returnTo: string;
  readonly mode: AuthMode;
  /** Step-up only: the session that asked, so the callback rotates that session and no other (§8.4). */
  readonly sidHash: string | null;
  readonly exp: IsoInstant;
}

/** COOKIE_KEY as an AES-256-GCM key: 32 bytes, as base64url or standard base64 (§12.1). Anything else is a fault. */
export async function cookieKey(raw: string): Promise<CryptoKey> {
  let bytes: Uint8Array | null;
  try {
    bytes = fromB64url(raw.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  } catch {
    bytes = null;
  }
  if (bytes === null || bytes.length !== KEY_BYTES) throw new AppError('INTERNAL', { reason: 'secret_invalid:COOKIE_KEY' });
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** RFC 7636's S256: base64url(SHA-256(ASCII(verifier))). */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(verifier))));
}

/** A fresh state, nonce and PKCE verifier (32 random bytes each), and what the identity provider is sent. */
export async function newAuthRequest(
  mode: AuthMode,
  returnTo: string,
  sidHash: string | null,
  now: IsoInstant,
): Promise<{ readonly state: AuthState; readonly request: AuthorizationRequest }> {
  const state: AuthState = { state: token(32), nonce: token(32), verifier: token(32), returnTo, mode, sidHash, exp: addMs(now, AUTH_STATE_MS) };
  return { state, request: { state: state.state, nonce: state.nonce, codeChallenge: await pkceChallenge(state.verifier), mode } };
}

/** `b64url(iv).b64url(ciphertext ‖ tag)`, AES-256-GCM under COOKIE_KEY. */
export async function sealAuthState(key: CryptoKey, s: AuthState): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, utf8.encode(JSON.stringify(s)));
  return `${b64url(iv)}.${b64url(new Uint8Array(sealed))}`;
}

function authState(v: unknown): AuthState | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const { state, nonce, verifier, returnTo, mode, sidHash, exp } = o;
  if (typeof state !== 'string' || !TOKEN.test(state) || typeof nonce !== 'string' || !TOKEN.test(nonce)) return null;
  if (typeof verifier !== 'string' || !TOKEN.test(verifier) || !ReturnPath.safeParse(returnTo).success) return null;
  if (typeof exp !== 'string' || !isIsoInstant(exp)) return null;
  if (mode === 'login' && sidHash === null) return { state, nonce, verifier, returnTo: returnTo as string, mode, sidHash, exp };
  if (mode === 'step_up' && typeof sidHash === 'string' && HASH.test(sidHash)) {
    return { state, nonce, verifier, returnTo: returnTo as string, mode, sidHash, exp };
  }
  return null;
}

/** The sealed state, or null when the value is not one this key sealed: wrong shape, wrong key, altered. */
export async function openAuthState(key: CryptoKey, sealed: string): Promise<AuthState | null> {
  const parts = sealed.split('.');
  if (parts.length !== 2) return null;
  try {
    const iv = fromB64url(parts[0] ?? '');
    if (iv.length !== IV_BYTES) return null;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, fromB64url(parts[1] ?? ''));
    return authState(JSON.parse(new TextDecoder().decode(plain)));
  } catch {
    return null;
  }
}

/** A refusal before D1: the outcome page and the reason for Workers Logs (AZ-102). */
export interface ClaimsRefusal {
  readonly outcome: 'failed' | 'work_account';
  readonly reason: string;
}

/**
 * §8.2's checks after the adapter's signature check, still before any read: the nonce this sign-in sent, a verified
 * address, and a hosted domain on the allow-list (AZ-06, AZ-08; `hd` is checked, not trusted as a hint).
 */
export function claimsRefusal(claims: IdentityClaims, nonce: string, hostedDomains: readonly string[]): ClaimsRefusal | null {
  if (claims.nonce !== nonce) return { outcome: 'failed', reason: 'nonce_mismatch' };
  if (!claims.emailVerified) return { outcome: 'work_account', reason: 'email_unverified' };
  const hd = claims.hd?.toLowerCase() ?? null;
  if (hd === null || !hostedDomains.includes(hd)) return { outcome: 'work_account', reason: 'hd_not_allowed' };
  return null;
}

/** AZ-27: Google returned `amr` for a privileged person without `mfa`. Missing `amr` passes (AZ-26, U11). */
export function mfaRefusal(amr: readonly string[] | null, privileged: boolean): 'mfa_missing' | null {
  return privileged && amr !== null && !amr.includes('mfa') ? 'mfa_missing' : null;
}

/**
 * AZ-26's freshness for a step-up: issued within 2 minutes; for a privileged session, `auth_time` within the 12-hour
 * Google session (AZ-27); and `amr`, when returned, with `mfa`. Claims Google didn't return pass.
 */
export function stepUpRefusal(claims: IdentityClaims, now: IsoInstant, privileged: boolean): 'step_up_stale' | 'auth_time_stale' | 'mfa_missing' | null {
  const at = Date.parse(now);
  const age = at - claims.iat * 1000;
  if (!(age <= STEP_UP_TOKEN_MS && age >= -CLOCK_SKEW_MS)) return 'step_up_stale';
  if (privileged && claims.authTime !== null && at - claims.authTime * 1000 > PRIVILEGED_AUTH_AGE_MS) return 'auth_time_stale';
  if (claims.amr !== null && !claims.amr.includes('mfa')) return 'mfa_missing';
  return null;
}
