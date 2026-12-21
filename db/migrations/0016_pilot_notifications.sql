CREATE TABLE `pilot_notification` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`kind` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`subject_id` text,
	`params_json` text DEFAULT '{}' NOT NULL,
	`due_on` text,
	`read_at` text,
	`done_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_notification_kind" CHECK("pilot_notification"."kind" IN ('rating_due','rating_last_call','checkin_due','checkin_last_call','self_feedback_asked')),
	CONSTRAINT "pilot_notification_params_json" CHECK(json_valid("pilot_notification"."params_json")),
	CONSTRAINT "pilot_notification_created_at" CHECK("pilot_notification"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_notification_updated_at" CHECK("pilot_notification"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_notification_version" CHECK("pilot_notification"."version" >= 1),
	CONSTRAINT "pilot_notification_read_at" CHECK("pilot_notification"."read_at" IS NULL OR "pilot_notification"."read_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_notification_done_at" CHECK("pilot_notification"."done_at" IS NULL OR "pilot_notification"."done_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_notification_due_on" CHECK("pilot_notification"."due_on" IS NULL OR date("pilot_notification"."due_on") IS "pilot_notification"."due_on"),
	CONSTRAINT "pilot_notification_dedupe_key" CHECK(length("pilot_notification"."dedupe_key") BETWEEN 1 AND 200),
	CONSTRAINT "pilot_notification_subject_id" CHECK("pilot_notification"."subject_id" IS NULL OR length("pilot_notification"."subject_id") BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_pilot_notification_dedupe` ON `pilot_notification` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `ix_pilot_notification_inbox` ON `pilot_notification` (`person_id`,`done_at`,`read_at`);--> statement-breakpoint
CREATE INDEX `ix_pilot_notification_recent` ON `pilot_notification` (`person_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `pilot_setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_setting_key" CHECK("pilot_setting"."key" IN ('email_paused')),
	CONSTRAINT "pilot_setting_value_json" CHECK(json_valid("pilot_setting"."value_json")),
	CONSTRAINT "pilot_setting_created_at" CHECK("pilot_setting"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_setting_updated_at" CHECK("pilot_setting"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_setting_version" CHECK("pilot_setting"."version" >= 1)
);
--> statement-breakpoint
-- A KPI's check-in cadence and a department's default one (P12). drizzle-kit wrote these two as table rebuilds; added columns keep the
-- tables, their rows and their triggers as they are (as 0008 adds `pilot_kpi.period`), and `pilot_kpi` is a parent of foreign keys.
ALTER TABLE `pilot_department_period` ADD `checkin` text DEFAULT 'monthly' NOT NULL CONSTRAINT "pilot_department_period_checkin" CHECK(`checkin` IN ('monthly','bimonthly','quarterly'));--> statement-breakpoint
ALTER TABLE `pilot_kpi` ADD `checkin` text DEFAULT 'monthly' NOT NULL CONSTRAINT "pilot_kpi_checkin" CHECK(`checkin` IN ('monthly','bimonthly','quarterly'));
