// Content encryption: the part any Worker may import (08 §12, D77, §A4.7). Nothing here holds or
// uses a key. It has base64url, the data key's year and reading an envelope's key id, which JOB-10
// needs to check §12.3 without decrypting. Sealing and opening live in ./content.ts, which pms-jobs
// never imports (LL-19, dependency-cruiser's jobs-never-decrypt).
import { isIsoDate, type IsoDate } from '../time/index.ts';

/** The envelope's format version: `v1.<keyId>.<b64url(iv)>.<b64url(ct‖tag)>` (D77). */
export const ENVELOPE_VERSION = 'v1';
/** AES-GCM's 96-bit IV and 128-bit tag (§12.2). */
export const IV_BYTES = 12;
export const TAG_BYTES = 16;

const KEY_ID = /^dk\d{4}$/;
const B64URL = /^[A-Za-z0-9_-]*$/;

/** Unpadded base64url (RFC 4648 §5). */
export function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodes unpadded base64url; throws RangeError on anything else. */
export function fromB64url(s: string): Uint8Array {
  if (!B64URL.test(s) || s.length % 4 === 1) throw new RangeError('not base64url');
  const binary = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export interface DataKeyYear {
  /** `dk<YYYY>`: the performance year that starts in YYYY (data_key.key_id). */
  readonly keyId: string;
  /** The year's first day (data_key.fy_start). */
  readonly fyStart: IsoDate;
}

/**
 * The data key for content dated `on`, a business date from the row (`record_on`, `period_to`,
 * `created_on`), so a row keeps its year's key for life (§12.2). `yearStartMonth` is the performance
 * year's first month, 1 to 12, from the pinned Company settings (CFG-001, §A4.7): this layer reads
 * no settings. With April, dk2026 covers 1 April 2026 to 31 March 2027.
 */
export function dataKeyFor(on: IsoDate, yearStartMonth: number): DataKeyYear {
  if (!isIsoDate(on)) throw new RangeError('not a date');
  if (!Number.isInteger(yearStartMonth) || yearStartMonth < 1 || yearStartMonth > 12) {
    throw new RangeError('year start month must be 1 to 12');
  }
  const year = Number(on.slice(0, 4));
  const month = Number(on.slice(5, 7));
  const start = month >= yearStartMonth ? year : year - 1;
  if (start < 1000 || start > 9999) throw new RangeError('year out of range');
  return {
    keyId: `dk${start}`,
    fyStart: `${start}-${String(yearStartMonth).padStart(2, '0')}-01` as IsoDate,
  };
}

export interface Envelope {
  readonly keyId: string;
  readonly iv: Uint8Array;
  /** Ciphertext with its tag appended. */
  readonly sealed: Uint8Array;
}

/** Reads a v1 envelope's parts, or null when `s` is not one. Checks the shape only, never the tag. */
export function parseEnvelope(s: string): Envelope | null {
  const parts = s.split('.');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) return null;
  const [, keyId = '', iv = '', sealed = ''] = parts;
  if (!KEY_ID.test(keyId)) return null;
  try {
    const ivBytes = fromB64url(iv);
    const sealedBytes = fromB64url(sealed);
    if (ivBytes.length !== IV_BYTES || sealedBytes.length < TAG_BYTES) return null;
    return { keyId, iv: ivBytes, sealed: sealedBytes };
  } catch {
    return null;
  }
}

/** The data key an envelope names, or null when `s` is not one (JOB-10's check of §12.3). */
export function envelopeKeyId(s: string): string | null {
  return parseEnvelope(s)?.keyId ?? null;
}
