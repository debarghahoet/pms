-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.
CREATE TRIGGER trg_pilot_department_period_version BEFORE UPDATE ON pilot_department_period
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pilot_kpi_month_version BEFORE UPDATE ON pilot_kpi_month
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pilot_kpi_rating_version BEFORE UPDATE ON pilot_kpi_rating
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
