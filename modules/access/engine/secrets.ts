// Session ids and the values compared at sign-in (08 §8.1, §A4.1a). WebCrypto only, so the same code runs in the
// Worker and in Node's tests.
import { AppError } from '@pms/platform/errors';
import { token } from '@pms/platform/ids';

const utf8 = new TextEncoder();
/** 32 random bytes as unpadded base64url (§8.1). */
const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;
/** §12.1's secrets are 32 random bytes; a pepper shorter than that is a configuration fault. */
const MIN_PEPPER = 32;

function hex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text)));
}

export async function sha256Hex(text: string): Promise<string> {
  return hex(await digest(text));
}

export function newSessionId(): string {
  return token(32);
}

/** A cookie value shaped like a session id. Anything else is no session, and costs no query. */
export function isSessionId(s: unknown): s is string {
  return typeof s === 'string' && SESSION_ID.test(s);
}

/** `session.id_hash = hex(SHA-256(sid ‖ SESSION_PEPPER))` (§8.1). Never with an empty or short pepper. */
export async function sessionIdHash(sid: string, pepper: string): Promise<string> {
  if (!isSessionId(sid)) throw new AppError('INTERNAL', { reason: 'session_id_shape' });
  if (pepper.trim().length < MIN_PEPPER) throw new AppError('INTERNAL', { reason: 'secret_missing:SESSION_PEPPER' });
  return sha256Hex(sid + pepper);
}

/**
 * §A4.1a step 2: the typed access code against the secret, as SHA-256 digests compared in constant time, so
 * neither the length nor the first differing character shows in the timing.
 */
export async function codeMatches(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
