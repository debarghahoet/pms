-- The PMS's own employee ID (owner, 29 Dec): `PMS-90001`, `PMS-90002`, ... on every person, whichever way they arrive (Keka, a file,
-- an admin's form, the bootstrap admin, a seed). It is added as a column, so `person` keeps its rows and triggers. The triggers below,
-- not the code, give it out, so no path can miss it (a new row is therefore at version 2); it is never changed, and the counter only
-- goes up, so none is used twice. The pilot is a trial (owner, 30 Dec), so it gives out only the reserved block PMS-90001 to
-- PMS-99999: the full product counts from PMS-00001 and never meets it, and the counter refuses to leave the block. And the
-- Keka matching mismatches kept for HR admins (`pilot_keka_mismatch`).
CREATE TABLE `pms_employee_counter` (
	`id` integer PRIMARY KEY NOT NULL,
	`last` integer NOT NULL,
	CONSTRAINT "pms_employee_counter_id" CHECK("pms_employee_counter"."id" = 1),
	CONSTRAINT "pms_employee_counter_last" CHECK("pms_employee_counter"."last" BETWEEN 90000 AND 99999)
);
--> statement-breakpoint
CREATE TABLE `pilot_keka_mismatch` (
	`hr_system_id` text NOT NULL,
	`kind` text NOT NULL,
	`person_id` text,
	`display_name` text NOT NULL,
	`keka_code` text,
	`keka_email` text,
	`found_at` text NOT NULL,
	PRIMARY KEY(`hr_system_id`, `kind`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_keka_mismatch_kind" CHECK("pilot_keka_mismatch"."kind" IN ('company_code_differs','company_code_taken','email_differs','email_matches_code_differs','code_matches_email_differs','email_linked_elsewhere','email_domain_not_allowed','no_company_code_in_keka')),
	CONSTRAINT "pilot_keka_mismatch_found_at" CHECK("pilot_keka_mismatch"."found_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE INDEX `ix_pilot_keka_mismatch_person` ON `pilot_keka_mismatch` (`person_id`);--> statement-breakpoint
ALTER TABLE `person` ADD `pms_employee_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_person_pms_employee_id` ON `person` (`pms_employee_id`);
--> statement-breakpoint
-- Everyone already here, oldest first. The `version` bump is what `trg_person_version` asks of every UPDATE.
UPDATE person SET pms_employee_id = n.pms_id, version = person.version + 1
  FROM (SELECT id, 'PMS-' || printf('%05d', 90000 + row_number() OVER (ORDER BY created_at, id)) AS pms_id FROM person) AS n
 WHERE person.id = n.id;
--> statement-breakpoint
INSERT INTO pms_employee_counter (id, last) SELECT 1, 90000 + count(*) FROM person;
--> statement-breakpoint
CREATE TRIGGER trg_person_pms_employee_id_assign AFTER INSERT ON person
WHEN NEW.pms_employee_id IS NULL
BEGIN
  INSERT INTO pms_employee_counter (id, last) VALUES (1, 90001) ON CONFLICT (id) DO UPDATE SET last = last + 1;
  UPDATE person SET pms_employee_id = (SELECT 'PMS-' || printf('%05d', last) FROM pms_employee_counter WHERE id = 1), version = version + 1
   WHERE id = NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER trg_person_pms_employee_id_fixed BEFORE UPDATE OF pms_employee_id ON person
WHEN OLD.pms_employee_id IS NOT NULL AND NEW.pms_employee_id IS NOT OLD.pms_employee_id
BEGIN SELECT RAISE(ABORT, 'pms_employee_id_fixed'); END;
