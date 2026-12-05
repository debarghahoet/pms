// Test-only tables for the batch platform's Worker tests, shaped like 08 §3.3 (batch_guard), §3.12
// (audit_event's partial dedupe index, an outbox with a natural key) and §3.14 (the version trigger).
// The real schema arrives with WI-LL-05; these are just enough to exercise runBatch against D1.
// D1's exec() splits on newlines, so each statement runs through prepare().run().
export const TEST_SCHEMA = [
  'CREATE TABLE batch_guard (code TEXT CONSTRAINT guard_failed CHECK (code IS NULL))',
  `CREATE TABLE widget (
     id TEXT PRIMARY KEY,
     state TEXT NOT NULL CHECK (state IN ('draft','submitted')),
     version INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TRIGGER trg_widget_version BEFORE UPDATE ON widget
   WHEN NEW.version IS NOT OLD.version + 1
   BEGIN SELECT RAISE(ABORT, 'stale'); END`,
  `CREATE TABLE widget_item (
     widget_id TEXT NOT NULL,
     seq INTEGER NOT NULL,
     label TEXT NOT NULL,
     PRIMARY KEY (widget_id, seq))`,
  `CREATE TABLE audit_event (
     seq INTEGER PRIMARY KEY,
     action TEXT NOT NULL,
     dedupe_key TEXT)`,
  'CREATE UNIQUE INDEX ux_audit_dedupe ON audit_event(dedupe_key) WHERE dedupe_key IS NOT NULL',
  `CREATE TABLE notification (
     id TEXT PRIMARY KEY,
     natural_key TEXT NOT NULL,
     state TEXT NOT NULL DEFAULT 'pending')`,
  'CREATE UNIQUE INDEX ux_notification_natural ON notification(natural_key)',
] as const;

export async function createTestSchema(db: D1Database): Promise<void> {
  for (const ddl of TEST_SCHEMA) await db.prepare(ddl).run();
}

export async function rowCounts(db: D1Database): Promise<Record<string, number>> {
  const tables = ['widget', 'widget_item', 'audit_event', 'notification'] as const;
  const results = await db.batch(tables.map((t) => db.prepare(`SELECT count(*) AS n FROM ${t}`)));
  return Object.fromEntries(tables.map((t, i) => [t, Number((results[i]?.results[0] as { n: number } | undefined)?.n)]));
}
