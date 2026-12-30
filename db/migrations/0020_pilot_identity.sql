-- Identity round 2 (owner, 30 Dec): the refused sign-ins of known people, kept for HR admins (`pilot_signin_problem`, AZ-12), and the
-- report-only Keka kind `no_company_address`. SQLite cannot change a CHECK, so `pilot_keka_mismatch` is rebuilt with its rows.
CREATE TABLE `pilot_signin_problem` (
	`person_id` text NOT NULL,
	`reason` text NOT NULL,
	`last_at` text NOT NULL,
	PRIMARY KEY(`person_id`, `reason`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_signin_problem_reason" CHECK("pilot_signin_problem"."reason" IN ('email_mismatch','link_not_active','identity_ambiguous','link_missing')),
	CONSTRAINT "pilot_signin_problem_last_at" CHECK("pilot_signin_problem"."last_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_pilot_keka_mismatch` (
	`hr_system_id` text NOT NULL,
	`kind` text NOT NULL,
	`person_id` text,
	`display_name` text NOT NULL,
	`keka_code` text,
	`keka_email` text,
	`found_at` text NOT NULL,
	PRIMARY KEY(`hr_system_id`, `kind`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_keka_mismatch_kind" CHECK("__new_pilot_keka_mismatch"."kind" IN ('company_code_differs','company_code_taken','email_differs','email_matches_code_differs','code_matches_email_differs','email_linked_elsewhere','email_domain_not_allowed','no_company_code_in_keka','no_company_address')),
	CONSTRAINT "pilot_keka_mismatch_found_at" CHECK("__new_pilot_keka_mismatch"."found_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
INSERT INTO `__new_pilot_keka_mismatch`("hr_system_id", "kind", "person_id", "display_name", "keka_code", "keka_email", "found_at") SELECT "hr_system_id", "kind", "person_id", "display_name", "keka_code", "keka_email", "found_at" FROM `pilot_keka_mismatch`;--> statement-breakpoint
DROP TABLE `pilot_keka_mismatch`;--> statement-breakpoint
ALTER TABLE `__new_pilot_keka_mismatch` RENAME TO `pilot_keka_mismatch`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `ix_pilot_keka_mismatch_person` ON `pilot_keka_mismatch` (`person_id`);