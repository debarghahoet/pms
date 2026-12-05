// Sealing and opening content (08 §12, D62, D72, D75, D77, §A4.7). AES-256-GCM through WebCrypto under
// one data key (DEK) per performance year, which a key-encryption key (KEK) from a pms-web secret wraps
// with AES-KW. The AAD binds a value to its table, column, row and version, so a ciphertext copied to
// any other place fails to open. pms-jobs never imports this file (LL-19, jobs-never-decrypt).
//
// Two lifetimes: `ContentKeys` lives for the isolate (the imported KEKs and the DEKs unwrapped so far,
// no I/O); a `KeyRing` is per invocation, over a data_key store bound to that invocation's db and budget.
import { AppError } from '../errors/index.ts';
import { log } from '../log/index.ts';
import type { IsoDate, IsoInstant } from '../time/index.ts';
import type { DataKeyRow, DataKeyStore } from './dal/data-key.ts';
import { b64url, dataKeyFor, ENVELOPE_VERSION, fromB64url, IV_BYTES, parseEnvelope, TAG_BYTES } from './index.ts';

const GCM = 'AES-GCM';
const KW = 'AES-KW';
const KEK_BYTES = 32;
const KEK_SECRET = /^CONTENT_KEK_V([1-9][0-9]*)$/;
const KEK_NUMBER = /^[1-9][0-9]*$/;
const IDENT = /^[a-z][a-z0-9_]*$/;
const FEEDBACK_ID = /^[A-Za-z0-9_.:-]+$/;
const ROW_ID_MAX = 200;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });

/** Every failure here is INTERNAL with a log-only reason: never key material, plaintext or ciphertext. */
function failed(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

/**
 * What a ciphertext is bound to (§12.2). A row value: `<table>|<column>|<rowId>|<version>` (D77); the
 * row id may hold `|` (import_row's `<batchId>:<unitKey>`) because the other three parts can't. A
 * feedback answer: `feedback|<requestId>|<questionId>`, with no row id, so it can move into an aggregate (D72).
 */
export type Aad =
  | { readonly kind: 'row'; readonly table: string; readonly column: string; readonly rowId: string; readonly version: number }
  | { readonly kind: 'feedback'; readonly requestId: string; readonly questionId: string };

export function aadString(a: Aad): string {
  if (a.kind === 'feedback') {
    if (!FEEDBACK_ID.test(a.requestId) || !FEEDBACK_ID.test(a.questionId)) throw failed('crypto_aad_invalid');
    return `feedback|${a.requestId}|${a.questionId}`;
  }
  const valid =
    IDENT.test(a.table) &&
    a.table !== 'feedback' &&
    IDENT.test(a.column) &&
    a.rowId.length > 0 &&
    a.rowId.length <= ROW_ID_MAX &&
    Number.isSafeInteger(a.version) &&
    a.version >= 1;
  if (!valid) throw failed('crypto_aad_invalid');
  return `${a.table}|${a.column}|${a.rowId}|${a.version}`;
}

/** §A1.6: an uploaded file's bytes, `upload|bytes|<id>|1`. */
export function uploadBytesAad(uploadId: string): Aad {
  return { kind: 'row', table: 'upload', column: 'bytes', rowId: uploadId, version: 1 };
}

/** The KEKs from pms-web's secrets (§12.1, §12.4). */
export interface Keks {
  /** `v<n>`, from KEK_CURRENT = n: the KEK that wraps new DEKs and re-wraps old ones. */
  readonly currentId: string;
  readonly current: CryptoKey;
  /** `v<n>` → AES-KW key for CONTENT_KEK_V<n>, not extractable. */
  readonly byId: ReadonlyMap<string, CryptoKey>;
}

function kekBytes(secret: unknown): Uint8Array | null {
  if (typeof secret !== 'string') return null;
  try {
    // base64url; standard base64 (with padding) is accepted, as `openssl rand -base64 32` writes it
    const bytes = fromB64url(secret.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
    return bytes.length === KEK_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * Imports CONTENT_KEK_V<n> (32 bytes, base64url) for every n present and checks KEK_CURRENT names
 * one of them. Fails closed: a KEK that isn't 32 bytes, or no current KEK, throws.
 */
export async function importKeks(secrets: Readonly<Record<string, unknown>>): Promise<Keks> {
  const byId = new Map<string, CryptoKey>();
  for (const [name, secret] of Object.entries(secrets)) {
    const n = KEK_SECRET.exec(name)?.[1];
    if (n === undefined) continue;
    const bytes = kekBytes(secret);
    if (!bytes) throw failed('crypto_kek_invalid');
    byId.set(`v${n}`, await crypto.subtle.importKey('raw', bytes, KW, false, ['wrapKey', 'unwrapKey']));
  }
  const n = String(secrets.KEK_CURRENT ?? '');
  const current = KEK_NUMBER.test(n) ? byId.get(`v${n}`) : undefined;
  if (!current) throw failed('crypto_kek_current_missing');
  return { currentId: `v${n}`, current, byId };
}

/** Lives for the isolate: the KEKs and the DEKs unwrapped so far, by key id (resolved keys only). */
export interface ContentKeys {
  readonly keks: Keks;
  readonly deks: Map<string, CryptoKey>;
}

export function contentKeys(keks: Keks): ContentKeys {
  return { keks, deks: new Map() };
}

export interface KeyRing {
  /** The DEK for content dated `on`; the first seal of a year creates it (§12.3). */
  sealKey(on: IsoDate): Promise<{ readonly keyId: string; readonly key: CryptoKey }>;
  /** The DEK an envelope names. */
  openKey(keyId: string): Promise<CryptoKey>;
}

export interface KeyRingOptions {
  /** The isolate's keys. */
  readonly keys: ContentKeys;
  /** This invocation's data_key store. */
  readonly store: DataKeyStore;
  /** The performance year's first month, 1 to 12, from the pinned Company settings (CFG-001). */
  readonly yearStartMonth: number;
  readonly now: () => IsoInstant;
}

/**
 * A DEK unwraps once per isolate, as a non-extractable key. A key cached here stays usable until the
 * isolate ends, even if its row later changes state. Sealing under a `decrypt_only` key is allowed:
 * the key follows the row's date (§12.2), so a late write to last year's row uses last year's key.
 */
export function keyRing({ keys, store, yearStartMonth, now }: KeyRingOptions): KeyRing {
  const { keks, deks } = keys;

  async function newWrappedDek(): Promise<{ wrappedDek: string; kekId: string }> {
    // 32 random bytes from WebCrypto's generator, wrapped at once; the extractable copy is dropped
    const dek = (await crypto.subtle.generateKey({ name: GCM, length: 256 }, true, ['encrypt', 'decrypt'])) as CryptoKey;
    const wrapped = await crypto.subtle.wrapKey('raw', dek, keks.current, KW);
    return { wrappedDek: b64url(new Uint8Array(wrapped)), kekId: keks.currentId };
  }

  async function rewrap(row: DataKeyRow, kek: CryptoKey, wrapped: Uint8Array): Promise<void> {
    // §12.4, lazily. A lost race (`stale`) or any other failure never fails the caller: the old
    // wrapping works while its KEK is deployed, and JOB-10 reports DEKs still under an old KEK.
    try {
      const extractable = await crypto.subtle.unwrapKey('raw', wrapped, kek, KW, GCM, true, ['encrypt', 'decrypt']);
      const rewrapped = await crypto.subtle.wrapKey('raw', extractable, keks.current, KW);
      await store.rewrap(row.keyId, row.version, b64url(new Uint8Array(rewrapped)), keks.currentId, now());
    } catch (e) {
      log.failure('crypto.rewrap_failed', e, { keyId: row.keyId });
    }
  }

  async function unwrap(row: DataKeyRow): Promise<CryptoKey> {
    if (row.state === 'destroyed') throw failed('crypto_key_destroyed');
    const kek = keks.byId.get(row.kekId);
    if (!kek) throw failed('crypto_kek_missing');
    let wrapped: Uint8Array;
    let key: CryptoKey;
    try {
      wrapped = fromB64url(row.wrappedDek);
      key = await crypto.subtle.unwrapKey('raw', wrapped, kek, KW, GCM, false, ['encrypt', 'decrypt']);
    } catch {
      throw failed('crypto_unwrap_failed');
    }
    if (row.kekId !== keks.currentId) await rewrap(row, kek, wrapped);
    deks.set(row.keyId, key);
    return key;
  }

  return {
    async sealKey(on) {
      const { keyId, fyStart } = dataKeyFor(on, yearStartMonth);
      const cached = deks.get(keyId);
      if (cached) return { keyId, key: cached };
      const row = (await store.get(keyId)) ?? (await store.create({ keyId, fyStart, ...(await newWrappedDek()), at: now() }));
      return { keyId, key: await unwrap(row) };
    },

    async openKey(keyId) {
      const cached = deks.get(keyId);
      if (cached) return cached;
      const row = await store.get(keyId);
      if (!row) throw failed('crypto_key_unknown');
      return unwrap(row);
    },
  };
}

async function encrypt(key: CryptoKey, aad: Aad, plain: Uint8Array): Promise<{ iv: Uint8Array; sealed: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const additionalData = encoder.encode(aadString(aad));
  const sealed = await crypto.subtle.encrypt({ name: GCM, iv, additionalData, tagLength: TAG_BYTES * 8 }, key, plain);
  return { iv, sealed: new Uint8Array(sealed) };
}

async function decrypt(key: CryptoKey, aad: Aad, iv: Uint8Array, sealed: Uint8Array): Promise<Uint8Array> {
  const additionalData = encoder.encode(aadString(aad));
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: GCM, iv, additionalData, tagLength: TAG_BYTES * 8 }, key, sealed));
  } catch {
    throw failed('crypto_open_failed');
  }
}

/** Seals `plain` for a row dated `on` (§12.2): `v1.<keyId>.<b64url(iv)>.<b64url(ct‖tag)>`. */
export async function seal(ring: KeyRing, plain: string, aad: Aad, on: IsoDate): Promise<string> {
  aadString(aad); // an invalid AAD fails before a key is created
  const { keyId, key } = await ring.sealKey(on);
  const { iv, sealed } = await encrypt(key, aad, encoder.encode(plain));
  return `${ENVELOPE_VERSION}.${keyId}.${b64url(iv)}.${b64url(sealed)}`;
}

/** Opens an envelope with the AAD it was sealed with; anything else fails, opaquely. */
export async function open(ring: KeyRing, envelope: string, aad: Aad): Promise<string> {
  aadString(aad);
  const parsed = parseEnvelope(envelope);
  if (!parsed) throw failed('crypto_envelope_invalid');
  const plain = await decrypt(await ring.openKey(parsed.keyId), aad, parsed.iv, parsed.sealed);
  try {
    return decoder.decode(plain);
  } catch {
    throw failed('crypto_open_failed');
  }
}

/** Sealed bytes: `iv‖ct‖tag`, raw. The key id is kept beside them (upload.key_id), not inside. */
export interface SealedBytes {
  readonly keyId: string;
  readonly bytes: Uint8Array;
}

/** §A4.7: the byte-array variant, for an uploaded file (AAD `uploadBytesAad(id)`). */
export async function sealBytes(ring: KeyRing, plain: Uint8Array, aad: Aad, on: IsoDate): Promise<SealedBytes> {
  aadString(aad);
  const { keyId, key } = await ring.sealKey(on);
  const { iv, sealed } = await encrypt(key, aad, plain);
  const bytes = new Uint8Array(IV_BYTES + sealed.length);
  bytes.set(iv, 0);
  bytes.set(sealed, IV_BYTES);
  return { keyId, bytes };
}

export async function openBytes(ring: KeyRing, sealed: SealedBytes, aad: Aad): Promise<Uint8Array> {
  aadString(aad);
  if (sealed.bytes.length < IV_BYTES + TAG_BYTES) throw failed('crypto_envelope_invalid');
  const key = await ring.openKey(sealed.keyId);
  return decrypt(key, aad, sealed.bytes.subarray(0, IV_BYTES), sealed.bytes.subarray(IV_BYTES)); // views: no copy of a large file
}
