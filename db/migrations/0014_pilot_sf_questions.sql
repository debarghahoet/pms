CREATE TABLE `pilot_sf_question` (
	`id` text PRIMARY KEY NOT NULL,
	`department_id` text,
	`text` text NOT NULL,
	`position` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_by` text,
	`updated_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_sf_question_archived" CHECK("pilot_sf_question"."archived" IN (0,1)),
	CONSTRAINT "pilot_sf_question_created_at" CHECK("pilot_sf_question"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_sf_question_updated_at" CHECK("pilot_sf_question"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_sf_question_version" CHECK("pilot_sf_question"."version" >= 1),
	CONSTRAINT "pilot_sf_question_text" CHECK(length("pilot_sf_question"."text") BETWEEN 1 AND 200),
	CONSTRAINT "pilot_sf_question_position" CHECK("pilot_sf_question"."position" >= 1)
);
--> statement-breakpoint
CREATE INDEX `ix_pilot_sf_question_dept` ON `pilot_sf_question` (`department_id`,`archived`,`position`);--> statement-breakpoint
-- The company set (decision P10): today's three questions, in today's order, with fixed ids. Departments with no set of their own use it.
INSERT INTO `pilot_sf_question` (`id`, `department_id`, `text`, `position`, `archived`, `created_at`, `updated_at`, `version`) VALUES
	('5f0c0001-0000-4000-8000-000000000001', NULL, 'What went well?', 1, 0, '2026-12-21T00:00:00.000Z', '2026-12-21T00:00:00.000Z', 1),
	('5f0c0001-0000-4000-8000-000000000002', NULL, 'What was hard?', 2, 0, '2026-12-21T00:00:00.000Z', '2026-12-21T00:00:00.000Z', 1),
	('5f0c0001-0000-4000-8000-000000000003', NULL, 'What do you want to get better at?', 3, 0, '2026-12-21T00:00:00.000Z', '2026-12-21T00:00:00.000Z', 1);
