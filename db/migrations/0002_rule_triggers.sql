-- Rule triggers (08 §3.14: 21; §A1.10: 9), written by hand. One trigger between breakpoints.
-- db/rule-triggers.worker.test.ts proves each one; npm run db:generate fails if a later migration
-- drops one (drizzle-kit rebuilds a table to change it, which drops its triggers).

-- One primary manager per date (BR-03, BR-04): no overlapping primary lines
CREATE TRIGGER trg_reporting_line_no_overlap BEFORE INSERT ON reporting_line
WHEN NEW.kind = 'primary' AND EXISTS (
  SELECT 1 FROM reporting_line r
   WHERE r.person_id = NEW.person_id AND r.kind = 'primary' AND r.voided_at IS NULL
     AND r.valid_from < COALESCE(NEW.valid_to, '9999-12-31')
     AND NEW.valid_from < COALESCE(r.valid_to, '9999-12-31'))
BEGIN SELECT RAISE(ABORT, 'line_overlap'); END;
--> statement-breakpoint
-- A line is history: only closing (or closing earlier) and voiding are allowed (BR-03)
CREATE TRIGGER trg_reporting_line_update_rules BEFORE UPDATE ON reporting_line
WHEN NEW.person_id IS NOT OLD.person_id OR NEW.manager_person_id IS NOT OLD.manager_person_id
  OR NEW.kind IS NOT OLD.kind OR NEW.valid_from IS NOT OLD.valid_from OR NEW.source IS NOT OLD.source
  OR OLD.voided_at IS NOT NULL
  OR (OLD.valid_to IS NOT NULL AND (NEW.valid_to IS NULL OR NEW.valid_to > OLD.valid_to))
BEGIN SELECT RAISE(ABORT, 'line_rules'); END;
--> statement-breakpoint
-- Append-only audit (AZ-104): no update; no delete inside one year (AZ-105's floor)
CREATE TRIGGER trg_audit_event_no_update BEFORE UPDATE ON audit_event
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER trg_audit_event_retention BEFORE DELETE ON audit_event
WHEN OLD.occurred_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-366 days')
BEGIN SELECT RAISE(ABORT, 'retention'); END;
--> statement-breakpoint
-- Immutable submitted versions (BR-32) and snapshots (D59)
CREATE TRIGGER trg_record_version_no_update BEFORE UPDATE ON record_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_record_version_no_delete BEFORE DELETE ON record_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_outcome_version_no_update BEFORE UPDATE ON outcome_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_outcome_version_no_delete BEFORE DELETE ON outcome_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_export_row_no_update BEFORE UPDATE ON export_row BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_export_row_no_delete BEFORE DELETE ON export_row BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_metric_actual_no_update BEFORE UPDATE ON metric_actual BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_metric_actual_no_delete BEFORE DELETE ON metric_actual BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_ack_no_update BEFORE UPDATE ON acknowledgement BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_ack_no_delete BEFORE DELETE ON acknowledgement BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_assignment_event_no_update BEFORE UPDATE ON assignment_event BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_assignment_event_no_delete BEFORE DELETE ON assignment_event BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
-- Published definitions are immutable; the only change is published → superseded (LL-22)
CREATE TRIGGER trg_programme_version_rules BEFORE UPDATE ON programme_version
WHEN OLD.state IN ('published','superseded','rejected')
 AND NOT (OLD.state = 'published' AND NEW.state = 'superseded'
          AND NEW.definition_json IS OLD.definition_json AND NEW.sha256 IS OLD.sha256)
BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_programme_version_no_delete BEFORE DELETE ON programme_version
WHEN OLD.state <> 'draft' BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_rating_def_version_rules BEFORE UPDATE ON rating_definition_version
WHEN OLD.state IN ('published','superseded','rejected')
 AND NOT (OLD.state = 'published' AND NEW.state = 'superseded' AND NEW.definition_json IS OLD.definition_json)
BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_rating_def_version_no_delete BEFORE DELETE ON rating_definition_version
WHEN OLD.state <> 'draft' BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
-- Release gate as defence in depth (PM-12, PM-13, AZ-55 c): the engine checks first.
-- date('now', '+330 minutes') is today's IST date.
CREATE TRIGGER trg_outcome_release_rules BEFORE UPDATE OF state ON outcome
WHEN NEW.state = 'released' AND OLD.state <> 'released' AND (
       OLD.state NOT IN ('submitted','approved')
    OR NEW.dept_head_state NOT IN ('off','approved','not_required')
    OR (NEW.release_on IS NOT NULL AND NEW.release_on > date('now', '+330 minutes')))
BEGIN SELECT RAISE(ABORT, 'release_gate'); END;
--> statement-breakpoint
-- §A1.10. A decided team change is history; only an HR correction's back-reference may be set later (D10, D50)
CREATE TRIGGER trg_team_change_rules BEFORE UPDATE ON team_change
WHEN OLD.state IN ('applied','declined','withdrawn','expired')
 AND NOT (NEW.state IS OLD.state AND NEW.decided_by_person_id IS OLD.decided_by_person_id
          AND NEW.effective_on IS OLD.effective_on AND NEW.to_manager_person_id IS OLD.to_manager_person_id
          AND OLD.corrected_by_id IS NULL AND NEW.corrected_by_id IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_team_change_no_delete BEFORE DELETE ON team_change BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
-- An approved Company settings version never changes (13 §2.1)
CREATE TRIGGER trg_company_settings_version_rules BEFORE UPDATE ON company_settings_version
WHEN OLD.state IN ('approved','rejected','withdrawn')
BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_company_settings_version_no_delete BEFORE DELETE ON company_settings_version
WHEN OLD.state <> 'draft' BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
-- A cycle keeps the Company settings version it opened with (13 §2.2, BR-10)
CREATE TRIGGER trg_cycle_settings_pinned BEFORE UPDATE OF company_settings_version_id ON cycle
WHEN OLD.state <> 'scheduled' AND NEW.company_settings_version_id IS NOT OLD.company_settings_version_id
BEGIN SELECT RAISE(ABORT, 'pinned'); END;
--> statement-breakpoint
-- A key result's quarter lies inside its objective's half (CFG-055; assumes no quarter splits a half, §A6 question 6)
CREATE TRIGGER trg_key_result_in_half BEFORE INSERT ON key_result
WHEN NOT EXISTS (SELECT 1 FROM objective o WHERE o.id = NEW.objective_id
                  AND o.period_from <= NEW.period_from AND NEW.period_to <= o.period_to)
BEGIN SELECT RAISE(ABORT, 'kr_outside_objective'); END;
--> statement-breakpoint
CREATE TRIGGER trg_key_result_in_half_upd BEFORE UPDATE OF objective_id, period_from, period_to ON key_result
WHEN NOT EXISTS (SELECT 1 FROM objective o WHERE o.id = NEW.objective_id
                  AND o.period_from <= NEW.period_from AND NEW.period_to <= o.period_to)
BEGIN SELECT RAISE(ABORT, 'kr_outside_objective'); END;
--> statement-breakpoint
-- Agreed goal versions are immutable (BR-32's pattern)
CREATE TRIGGER trg_goal_version_no_update BEFORE UPDATE ON goal_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER trg_goal_version_no_delete BEFORE DELETE ON goal_version BEGIN SELECT RAISE(ABORT, 'immutable'); END;
