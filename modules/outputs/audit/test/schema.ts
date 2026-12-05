// Test-only tables for the audit module's Worker tests. The audit tables are 08 §3.12's DDL as
// written (`/* ts(x) */` expanded as §3.1 does), with §3.14's two audit triggers and §3.3's
// batch_guard. Two stand-ins complete it: `person`, only the key person_ref references, and `widget`,
// an aggregate root with the version trigger, so tests compose §5.0 batches. The real schema arrives
// with WI-LL-05 in db/; this mirrors it, as packages/platform/db/test-schema.ts does.
// D1's exec() splits on newlines, so each statement runs through prepare().run().
export const AUDIT_TEST_SCHEMA = [
  'CREATE TABLE batch_guard (code TEXT CONSTRAINT guard_failed CHECK (code IS NULL))',
  'CREATE TABLE person (id TEXT PRIMARY KEY)',
  `CREATE TABLE widget (
     id TEXT PRIMARY KEY,
     state TEXT NOT NULL CHECK (state IN ('draft','submitted')),
     version INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TRIGGER trg_widget_version BEFORE UPDATE ON widget
   WHEN NEW.version IS NOT OLD.version + 1
   BEGIN SELECT RAISE(ABORT, 'stale'); END`,
  `CREATE TABLE audit_event (
     seq                INTEGER PRIMARY KEY,
     event_id           TEXT NOT NULL,
     occurred_at        TEXT NOT NULL,
     actor_type         TEXT NOT NULL CHECK (actor_type IN ('person','system','break_glass')),
     actor_person_ref   TEXT,
     on_behalf_of_ref   TEXT,
     session_id_hash    TEXT,
     request_id         TEXT,
     ip_prefix          TEXT,
     ua_hash            TEXT,
     action             TEXT NOT NULL,
     resource_type      TEXT NOT NULL,
     resource_ids_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(resource_ids_json)),
     subject_person_ref TEXT,
     programme_id       TEXT,
     cycle_id           TEXT,
     basis              TEXT,
     grant_id           TEXT,
     decision           TEXT NOT NULL CHECK (decision IN ('allow','deny','not_found')),
     reason_code        TEXT,
     details_json       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
     dedupe_key         TEXT)`,
  'CREATE INDEX ix_audit_actor ON audit_event(actor_person_ref, seq)',
  'CREATE INDEX ix_audit_subject ON audit_event(subject_person_ref, seq)',
  'CREATE UNIQUE INDEX ux_audit_dedupe ON audit_event(dedupe_key) WHERE dedupe_key IS NOT NULL',
  `CREATE TABLE audit_digest (
     day_ist           TEXT PRIMARY KEY CHECK (date(day_ist) IS day_ist),
     first_seq         INTEGER NOT NULL,
     last_seq          INTEGER NOT NULL,
     event_count       INTEGER NOT NULL,
     prev_chain_sha256 TEXT NOT NULL,
     chain_sha256      TEXT NOT NULL,
     computed_at       TEXT NOT NULL,
     recomputed_at     TEXT CHECK (recomputed_at IS NULL OR recomputed_at LIKE '____-__-__T__:__:__.___Z'),
     recompute_ok      INTEGER CHECK (recompute_ok IS NULL OR recompute_ok IN (0,1))
   ) WITHOUT ROWID`,
  `CREATE TABLE person_ref (
     ref           TEXT PRIMARY KEY,
     person_id     TEXT NOT NULL UNIQUE REFERENCES person(id),
     created_at    TEXT NOT NULL,
     anonymised_at TEXT CHECK (anonymised_at IS NULL OR anonymised_at LIKE '____-__-__T__:__:__.___Z')
   ) WITHOUT ROWID`,
  `CREATE TRIGGER trg_audit_event_no_update BEFORE UPDATE ON audit_event
   BEGIN SELECT RAISE(ABORT, 'append_only'); END`,
  `CREATE TRIGGER trg_audit_event_retention BEFORE DELETE ON audit_event
   WHEN OLD.occurred_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-366 days')
   BEGIN SELECT RAISE(ABORT, 'retention'); END`,
  // A stand-in for §3's job_run, enough for the §9.1 dispatcher's batch: a chunk's writes and its cursor.
  `CREATE TABLE job_run (
     id          TEXT PRIMARY KEY,
     state       TEXT NOT NULL CHECK (state IN ('pending','done')),
     cursor_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(cursor_json)))`,
] as const;

export async function createAuditTestSchema(db: D1Database): Promise<void> {
  for (const ddl of AUDIT_TEST_SCHEMA) await db.prepare(ddl).run();
}

/** Every test table, a referencing table before the one it references. */
const TABLES = ['job_run', 'person_ref', 'person', 'audit_digest', 'audit_event', 'widget', 'batch_guard'] as const;

/**
 * Drops and recreates every test table, for tests that need audit_event to themselves: the digest
 * chain spans the whole table. DROP TABLE removes a table's triggers before its rows, so the
 * retention trigger does not stop it.
 */
export async function resetAuditTestSchema(db: D1Database): Promise<void> {
  for (const table of TABLES) await db.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  await createAuditTestSchema(db);
}

export interface StoredAuditRow {
  readonly seq: number;
  readonly event_id: string;
  readonly occurred_at: string;
  readonly actor_type: string;
  readonly actor_person_ref: string | null;
  readonly on_behalf_of_ref: string | null;
  readonly session_id_hash: string | null;
  readonly request_id: string | null;
  readonly ip_prefix: string | null;
  readonly ua_hash: string | null;
  readonly action: string;
  readonly resource_type: string;
  readonly resource_ids_json: string;
  readonly subject_person_ref: string | null;
  readonly programme_id: string | null;
  readonly cycle_id: string | null;
  readonly basis: string | null;
  readonly grant_id: string | null;
  readonly decision: string;
  readonly reason_code: string | null;
  readonly details_json: string;
  readonly dedupe_key: string | null;
}

export async function auditRows(db: D1Database): Promise<StoredAuditRow[]> {
  const { results } = await db.prepare('SELECT * FROM audit_event ORDER BY seq').all<StoredAuditRow>();
  return results;
}
