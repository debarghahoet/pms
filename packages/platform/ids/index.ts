// Keys and random tokens (08 §2.1, §1.1). Keys are UUIDv4 from crypto.randomUUID(): never sequential,
// never anything else in a URL (D77, AZ-38). Tokens are random bytes in base64url, for session ids,
// OAuth state, nonces and PKCE verifiers (§8).

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function uuid(): string {
  return crypto.randomUUID();
}

/** A lower-case UUIDv4, the only key shape the API accepts (Idempotency-Key included, §7.1). */
export function isUuid(s: unknown): s is string {
  return typeof s === 'string' && UUID_V4.test(s);
}

/** `bytes` random bytes (default 32, 256 bits) as unpadded base64url. */
export function token(bytes = 32): string {
  if (!Number.isInteger(bytes) || bytes < 16 || bytes > 1024) throw new RangeError('token size must be 16 to 1024 bytes');
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  for (const b of raw) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
