-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.
CREATE TRIGGER trg_data_key_version BEFORE UPDATE ON data_key
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_maintenance_mode_version BEFORE UPDATE ON maintenance_mode
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_org_unit_version BEFORE UPDATE ON org_unit
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pause_window_version BEFORE UPDATE ON pause_window
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_person_version BEFORE UPDATE ON person
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_quota_status_version BEFORE UPDATE ON quota_status
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
