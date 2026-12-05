-- WI-LL-01 spike schema (08 §1.2, §14.2). Applied to remote staging D1; dropped after the run.
DROP TABLE IF EXISTS spike_item;
DROP TABLE IF EXISTS spike_audit;
DROP TABLE IF EXISTS spike_response;
DROP TABLE IF EXISTS spike_batch_guard;
DROP TABLE IF EXISTS spike_wr;
-- U4: date and timestamp CHECKs accepted in CREATE TABLE
CREATE TABLE spike_item (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL CHECK (created_at LIKE '____-__-__T__:__:__.___Z'),
  due_on TEXT CHECK (due_on IS NULL OR date(due_on) IS due_on)
);
-- U1: version trigger raising 'stale'
CREATE TRIGGER spike_item_version BEFORE UPDATE ON spike_item
WHEN NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
-- U2: partial unique indexes with ON CONFLICT; append-only trigger (D61)
CREATE TABLE spike_audit (id TEXT PRIMARY KEY, dedupe_key TEXT, action TEXT NOT NULL);
CREATE UNIQUE INDEX spike_audit_dedupe ON spike_audit (dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE TRIGGER spike_audit_no_delete BEFORE DELETE ON spike_audit BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TABLE spike_response (id TEXT PRIMARY KEY, handle TEXT, answer TEXT NOT NULL, withdrawn INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX spike_response_handle ON spike_response (handle) WHERE withdrawn = 0;
-- U3: guard table whose CHECK is named guard_failed
CREATE TABLE spike_batch_guard (code TEXT CONSTRAINT guard_failed CHECK (code IS NULL));
-- U10: WITHOUT ROWID table
CREATE TABLE spike_wr (id TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
