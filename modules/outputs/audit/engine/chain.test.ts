// The canonical form and the chain link behind every emailed digest (AZ-104). The literals below were
// computed once with Node's own SHA-256, outside this code: a change that alters any of them breaks
// every digest already sent, so it must fail here first.
import { describe, expect, it } from 'vitest';
import { CANONICAL_COLUMNS, canonicalLine, chainLink, GENESIS_CHAIN } from './chain.ts';
import { sha256Hex } from './sha256.ts';

const ROW = {
  seq: 1,
  event_id: '0b6f0f8e-7f0e-4c1a-9d55-3e7c2f8b1a01',
  occurred_at: '2027-01-12T05:00:00.000Z',
  actor_type: 'person',
  actor_person_ref: '5f1d2c3b-4a59-4687-9e2d-1c3b4a596877',
  on_behalf_of_ref: null,
  session_id_hash: null,
  request_id: 'req-1',
  ip_prefix: null,
  ua_hash: null,
  action: 'checkin.view',
  resource_type: 'record',
  resource_ids_json: '["8c405f6e-7d8c-49ba-b150-4f6e7d8c9baa"]',
  subject_person_ref: '6a2e3d4c-5b6a-4798-8f3e-2d4c5b6a7988',
  programme_id: null,
  cycle_id: null,
  basis: 'primary_manager',
  grant_id: null,
  decision: 'allow',
  reason_code: null,
  details_json: '{}',
  dedupe_key: 'read:2027-01-12:5f1d2c3b-4a59-4687-9e2d-1c3b4a596877:checkin.view:record:8c405f6e-7d8c-49ba-b150-4f6e7d8c9baa',
} as const;

const LINE =
  '[1,"0b6f0f8e-7f0e-4c1a-9d55-3e7c2f8b1a01","2027-01-12T05:00:00.000Z","person","5f1d2c3b-4a59-4687-9e2d-1c3b4a596877",null,null,"req-1",null,null,' +
  '"checkin.view","record","[\\"8c405f6e-7d8c-49ba-b150-4f6e7d8c9baa\\"]","6a2e3d4c-5b6a-4798-8f3e-2d4c5b6a7988",null,null,"primary_manager",null,"allow",null,"{}",' +
  '"read:2027-01-12:5f1d2c3b-4a59-4687-9e2d-1c3b4a596877:checkin.view:record:8c405f6e-7d8c-49ba-b150-4f6e7d8c9baa"]\n';

describe('canonicalLine', () => {
  it('is a JSON array of every column as stored, in the fixed order, then a newline', () => {
    expect(canonicalLine(ROW)).toBe(LINE);
    expect(sha256Hex(LINE)).toBe('c64af9d187f5f3dfc5ca4a2ecdb6f2b2dda960be9ed08b63311d8faba791ce0c');
  });

  it('follows the column list, not the order of the row object, and ignores anything else', () => {
    const reversed = Object.fromEntries(Object.entries(ROW).reverse());
    expect(canonicalLine({ ...reversed, extra: 'x' })).toBe(LINE);
    expect(CANONICAL_COLUMNS).toHaveLength(22);
    expect(new Set(CANONICAL_COLUMNS).size).toBe(22);
  });

  it('keeps stored JSON text as written and non-ASCII text unescaped', () => {
    const line = canonicalLine({ ...ROW, details_json: '{ "fields": ["é"] }' });
    expect(line).toContain('"{ \\"fields\\": [\\"é\\"] }"');
  });

  it('refuses a value D1 could not have returned for a column written by the audit writer', () => {
    const bad: Record<string, unknown>[] = [
      { ...ROW, seq: '1' },
      { ...ROW, seq: 1.5 },
      { ...ROW, event_id: undefined },
      { ...ROW, details_json: 7 },
      { ...ROW, details_json: new Uint8Array([1]) },
    ];
    for (const row of bad) expect(() => canonicalLine(row)).toThrow(RangeError);
    const missing: Record<string, unknown> = { ...ROW };
    delete missing.action;
    expect(() => canonicalLine(missing)).toThrow(RangeError);
  });
});

describe('chainLink', () => {
  it('hashes the previous value and the day hash as 64 raw bytes, from 32 zero bytes', () => {
    expect(GENESIS_CHAIN).toBe('0'.repeat(64));
    // A day with no events hashes to SHA-256 of nothing.
    expect(chainLink(GENESIS_CHAIN, sha256Hex(''))).toBe('1c9ecec90e28d2461650418635878a5c91e49f47586ecf75f2b0cbb94e897112');
    expect(chainLink(GENESIS_CHAIN, sha256Hex(LINE))).toBe('73e238709bb6519eda015f500e1e6cdaaf8297aa4b4015602d2339f6c419cc2f');
  });

  it('refuses anything but two lower-case SHA-256 values', () => {
    const day = sha256Hex('');
    for (const [prev, hash] of [
      ['', day],
      [GENESIS_CHAIN, day.toUpperCase()],
      [GENESIS_CHAIN, day.slice(1)],
      [`${GENESIS_CHAIN}00`, day],
    ] as const) {
      expect(() => chainLink(prev, hash)).toThrow(RangeError);
    }
  });
});
