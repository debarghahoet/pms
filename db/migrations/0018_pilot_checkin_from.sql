-- The month a KPI's check-in cadence applies from (P12 review R3): set when a KPI is made and whenever its cadence changes; NULL (every KPI
-- made before this) is the month the KPI was made. drizzle-kit wrote it as a table rebuild; an added column keeps the table, its rows and
-- its triggers as they are (as 0016 adds `pilot_kpi.checkin`), and `pilot_kpi` is a parent of foreign keys.
ALTER TABLE `pilot_kpi` ADD `checkin_from` text CONSTRAINT "pilot_kpi_checkin_from" CHECK(`checkin_from` IS NULL OR (`checkin_from` GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(`checkin_from`, 6, 2) BETWEEN '01' AND '12'));--> statement-breakpoint
-- Every self feedback request still open gets its inbox item (P12 review S3), as API-383 makes it, dated when it was asked: SQL only, so no
-- email goes out for an old request. The same statement as the scheduled run's repair (ASK_ITEMS_REPAIR_SQL, modules/pilot/notify/reminders.ts).
INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, subject_id, params_json, created_at, updated_at)
SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-'
         || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
       s.person_id, 'self_feedback_asked', 'sf_asked:' || s.id, s.id, '{}', COALESCE(s.requested_at, s.created_at), COALESCE(s.requested_at, s.created_at)
  FROM pilot_self_feedback s
 WHERE s.state = 'requested' AND NOT EXISTS (SELECT 1 FROM pilot_notification n WHERE n.dedupe_key = 'sf_asked:' || s.id)
ON CONFLICT (dedupe_key) DO NOTHING;
