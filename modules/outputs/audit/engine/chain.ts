// The daily digest chain (AZ-104): digest(d) = SHA-256(digest(d−1) ‖ SHA-256 of day d's events in
// canonical form, in seq order). These definitions fix every emailed value: changing the canonical
// form or the link invalidates every digest already sent, so tests pin both with golden vectors.
import { fromHex, Sha256, toHex } from './sha256.ts';

/**
 * Every audit_event column, in the order hashed. A column added to audit_event later is outside the
 * chain until it joins this list from a stated day.
 */
export const CANONICAL_COLUMNS = [
  'seq',
  'event_id',
  'occurred_at',
  'actor_type',
  'actor_person_ref',
  'on_behalf_of_ref',
  'session_id_hash',
  'request_id',
  'ip_prefix',
  'ua_hash',
  'action',
  'resource_type',
  'resource_ids_json',
  'subject_person_ref',
  'programme_id',
  'cycle_id',
  'basis',
  'grant_id',
  'decision',
  'reason_code',
  'details_json',
  'dedupe_key',
] as const;

export type CanonicalColumn = (typeof CANONICAL_COLUMNS)[number];
/** An audit_event row as D1 returns it. */
export type StoredEvent = { readonly seq: number } & { readonly [K in Exclude<CanonicalColumn, 'seq'>]: string | null };

/** The chain value before the first digested day: 32 zero bytes. */
export const GENESIS_CHAIN = '0'.repeat(64);

const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * One event's canonical form: a JSON array of every column as stored, then a newline. The JSON
 * columns are hashed as their stored text, never re-parsed, so the form is exactly what D1 holds.
 * A value of any other type (a BLOB written behind the application's back) throws RangeError.
 */
export function canonicalLine(row: Readonly<Record<string, unknown>>): string {
  const values = CANONICAL_COLUMNS.map((column) => {
    const v = row[column];
    if (column === 'seq' ? !Number.isSafeInteger(v) : v !== null && typeof v !== 'string') throw new RangeError(`audit_event.${column} is not as written`);
    return v;
  });
  return `${JSON.stringify(values)}\n`;
}

/** The chain value for a day: SHA-256 of the previous value's 32 bytes, then the day hash's 32 bytes. */
export function chainLink(prevChain: string, dayHash: string): string {
  if (!SHA256_HEX.test(prevChain) || !SHA256_HEX.test(dayHash)) throw new RangeError('not a SHA-256 value');
  return toHex(new Sha256().update(fromHex(prevChain)).update(fromHex(dayHash)).digest());
}
