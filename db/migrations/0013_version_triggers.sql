-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.
CREATE TRIGGER trg_pilot_org_override_version BEFORE UPDATE ON pilot_org_override
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pilot_position_version BEFORE UPDATE ON pilot_position
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pilot_position_assignment_version BEFORE UPDATE ON pilot_position_assignment
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
