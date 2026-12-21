-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.
CREATE TRIGGER trg_pilot_sf_question_version BEFORE UPDATE ON pilot_sf_question
WHEN NEW.version IS NOT OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'stale'); END;
