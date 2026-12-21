-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.
CREATE TRIGGER trg_pilot_notification_version BEFORE UPDATE ON pilot_notification
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pilot_setting_version BEFORE UPDATE ON pilot_setting
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
