// Sealing the content tier (08 §12; WI-LL-07). The seed writes envelopes the Worker opens with its own keys: each
// year's DEK is derived from the current KEK (HMAC-SHA-256, a seed-only label) and stored wrapped with AES-KW, as
// §12.3 stores a random one; each IV is derived from the AAD and the plaintext. So the same KEK and seed give the
// same file, and a second run writes nothing. Only the seed derives keys this way: the Worker's own DEKs stay random.
// The header inserts each year's data_key row if absent, and aborts the file if the row exists with another key.
import { b64url, dataKeyFor, ENVELOPE_VERSION, fromB64url } from '@pms/platform/crypto';
import { aadString } from '@pms/platform/crypto/content';
import type { IsoDate } from '@pms/platform/time';
import { SEED_NAMESPACE } from './ids.ts';
import { literal, type SealFn } from './sql.ts';
import { isSealed, type Op } from './writer.ts';

const KEK_SECRET = /^CONTENT_KEK_V([1-9][0-9]*)$/;

/** The current KEK from `CONTENT_KEK_V<n>` and `KEK_CURRENT`, as `importKeks` reads them; undefined if absent. */
export function currentKek(env: Readonly<Record<string, string | undefined>>): { readonly id: string; readonly raw: Uint8Array } | undefined {
  const n = env.KEK_CURRENT?.trim();
  if (!n) return undefined;
  const secret = Object.entries(env).find(([name]) => KEK_SECRET.exec(name)?.[1] === n)?.[1];
  if (!secret) return undefined;
  const raw = fromB64url(secret.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  if (raw.length !== 32) throw new Error('seed: the current KEK is not 32 bytes');
  return { id: `v${n}`, raw };
}

export interface Sealer {
  readonly seal: SealFn;
  /** The statements that go before the content rows: each year's data_key row, and the guard. */
  readonly header: readonly string[];
}

const encoder = new TextEncoder();

/** A sealer for every sealed cell in `ops`, with the data_key rows they need, stamped `at`. */
export async function seedSealer(kek: { readonly id: string; readonly raw: Uint8Array }, ops: readonly Op[], yearStartMonth: number, at: string): Promise<Sealer> {
  const hmac = await crypto.subtle.importKey('raw', kek.raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derive = async (label: string) => new Uint8Array(await crypto.subtle.sign('HMAC', hmac, encoder.encode(`${SEED_NAMESPACE}|${label}`)));
  const wrapper = await crypto.subtle.importKey('raw', kek.raw, 'AES-KW', false, ['wrapKey']);
  const ivKey = await crypto.subtle.importKey('raw', await derive('iv'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);

  const years = new Map<string, { fyStart: string; key: CryptoKey; wrapped: string }>();
  for (const op of ops) {
    if (op.op === 'link') continue;
    for (const cell of op.op === 'fill' ? [op.value] : Object.values(op.row)) {
      if (!isSealed(cell)) continue;
      const { keyId, fyStart } = dataKeyFor(cell.on as IsoDate, yearStartMonth);
      if (years.has(keyId)) continue;
      const key = await crypto.subtle.importKey('raw', await derive(`dek|${keyId}`), 'AES-GCM', true, ['encrypt']);
      const wrapped = b64url(new Uint8Array(await crypto.subtle.wrapKey('raw', key, wrapper, 'AES-KW')));
      years.set(keyId, { fyStart, key, wrapped });
    }
  }

  const header: string[] = [];
  for (const [keyId, y] of [...years].sort(([a], [b]) => (a < b ? -1 : 1))) {
    header.push(
      `INSERT INTO data_key (key_id, fy_start, wrapped_dek, kek_id, state, created_at, updated_at) ` +
        `SELECT ${literal(keyId)}, ${literal(y.fyStart)}, ${literal(y.wrapped)}, ${literal(kek.id)}, 'active', ${literal(at)}, ${literal(at)} ` +
        `WHERE NOT EXISTS (SELECT 1 FROM data_key WHERE key_id = ${literal(keyId)});`,
      `INSERT INTO batch_guard SELECT 'seed_data_key_differs' WHERE EXISTS ` +
        `(SELECT 1 FROM data_key WHERE key_id = ${literal(keyId)} AND wrapped_dek <> ${literal(y.wrapped)});`,
    );
  }

  const seal: SealFn = async (cell) => {
    const { keyId } = dataKeyFor(cell.on as IsoDate, yearStartMonth);
    const year = years.get(keyId);
    if (!year) throw new Error(`seed: no data key for ${keyId}`);
    const aad = aadString(cell.aad);
    const iv = new Uint8Array(await crypto.subtle.sign('HMAC', ivKey, encoder.encode(`${aad}\u0000${cell.plain}`))).slice(0, 12);
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad) }, year.key, encoder.encode(cell.plain));
    return `${ENVELOPE_VERSION}.${keyId}.${b64url(iv)}.${b64url(new Uint8Array(sealed))}`;
  };
  return { seal, header };
}
