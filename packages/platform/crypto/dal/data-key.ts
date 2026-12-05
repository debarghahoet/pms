// data_key (08 §3.3, §12.3, §12.4): one wrapped data key (DEK) per performance year. Raw SQL lives in
// dal/ (LL-11). Wrapped DEKs only, never a key-encryption key or an unwrapped DEK, so pms-jobs may use
// this file too (JOB-10 reports DEKs still wrapped by an old KEK).
import type { dataKey } from '../../../../db/schema/platform.ts';
import { prepare, readBatch, runBatch } from '../../db/index.ts';
import { AppError } from '../../errors/index.ts';
import type { Budget } from '../../quota/index.ts';
import type { IsoDate, IsoInstant } from '../../time/index.ts';

export type DataKeyState = (typeof dataKey.$inferSelect)['state'];

export interface DataKeyRow {
  readonly keyId: string;
  readonly fyStart: IsoDate;
  /** AES-KW(KEK, DEK), base64url. */
  readonly wrappedDek: string;
  /** The KEK that wrapped it: `v<n>` for the secret CONTENT_KEK_V<n>. */
  readonly kekId: string;
  readonly state: DataKeyState;
  readonly version: number;
}

export interface NewDataKey {
  readonly keyId: string;
  readonly fyStart: IsoDate;
  readonly wrappedDek: string;
  readonly kekId: string;
  readonly at: IsoInstant;
}

export interface DataKeyStore {
  get(keyId: string): Promise<DataKeyRow | null>;
  /**
   * Inserts the key unless it exists, then reads it back: when another isolate won the race, its row
   * is returned (§12.3). The newest year's key is the one active key (ux_data_key_active): the same
   * batch demotes active keys of earlier years, and a key for an earlier year starts as decrypt_only.
   */
  create(key: NewDataKey): Promise<DataKeyRow>;
  /** Re-wraps under the current KEK (§12.4): `version = expected + 1`, so a lost race raises `stale`. */
  rewrap(keyId: string, expectedVersion: number, wrappedDek: string, kekId: string, at: IsoInstant): Promise<void>;
}

interface Raw {
  key_id: string;
  fy_start: string;
  wrapped_dek: string;
  kek_id: string;
  state: DataKeyState;
  version: number;
}

const SELECT = 'SELECT key_id, fy_start, wrapped_dek, kek_id, state, version FROM data_key WHERE key_id = :key_id';

const DEMOTE_EARLIER = `UPDATE data_key SET state = 'decrypt_only', updated_at = :at, version = version + 1
 WHERE state = 'active' AND fy_start < :fy_start`;

// INSERT … SELECT needs a WHERE before ON CONFLICT to parse (SQLite's upsert ambiguity).
const INSERT_IF_ABSENT = `INSERT INTO data_key (key_id, fy_start, wrapped_dek, kek_id, state, created_at, updated_at)
SELECT :key_id, :fy_start, :wrapped_dek, :kek_id,
       CASE WHEN EXISTS (SELECT 1 FROM data_key WHERE state = 'active') THEN 'decrypt_only' ELSE 'active' END,
       :at, :at
 WHERE true
ON CONFLICT (key_id) DO NOTHING`;

const REWRAP = `UPDATE data_key SET wrapped_dek = :wrapped_dek, kek_id = :kek_id, updated_at = :at, version = :expected + 1
 WHERE key_id = :key_id`;

function rowOf(raw: Raw | undefined): DataKeyRow | null {
  if (!raw) return null;
  return {
    keyId: raw.key_id,
    fyStart: raw.fy_start as IsoDate,
    wrappedDek: raw.wrapped_dek,
    kekId: raw.kek_id,
    state: raw.state,
    version: raw.version,
  };
}

/** The store over D1, for one invocation: every call counts against `budget` (LL-13). */
export function d1DataKeyStore(db: D1Database, budget: Budget): DataKeyStore {
  return {
    async get(keyId) {
      const [result] = await readBatch(db, [prepare(db, SELECT, { key_id: keyId })], budget);
      return rowOf(result?.results[0] as Raw | undefined);
    },

    async create(key) {
      const params = { key_id: key.keyId, fy_start: key.fyStart, wrapped_dek: key.wrappedDek, kek_id: key.kekId, at: key.at };
      const result = await runBatch(
        db,
        {
          changes: [prepare(db, DEMOTE_EARLIER, { at: key.at, fy_start: key.fyStart }), prepare(db, INSERT_IF_ABSENT, params)],
          audit: [],
          outbox: [],
          reads: [prepare(db, SELECT, { key_id: key.keyId })],
        },
        { budget },
      );
      const row = result.replayed ? null : rowOf(result.reads[0]?.results[0] as Raw | undefined);
      if (!row) throw new AppError('INTERNAL', { reason: 'data_key_missing_after_insert' });
      return row;
    },

    async rewrap(keyId, expectedVersion, wrappedDek, kekId, at) {
      const stmt = prepare(db, REWRAP, { wrapped_dek: wrappedDek, kek_id: kekId, at, expected: expectedVersion, key_id: keyId });
      await runBatch(
        db,
        { versionBump: { stmt, table: 'data_key', id: keyId, expected: expectedVersion }, changes: [], audit: [], outbox: [] },
        { budget },
      );
    },
  };
}
