CREATE TABLE `pilot_department_period` (
	`org_unit_id` text PRIMARY KEY NOT NULL,
	`period` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_department_period_period" CHECK("pilot_department_period"."period" IN ('monthly','quarterly','half_yearly','yearly')),
	CONSTRAINT "pilot_department_period_created_at" CHECK("pilot_department_period"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_department_period_updated_at" CHECK("pilot_department_period"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_department_period_version" CHECK("pilot_department_period"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE `pilot_kpi_rating` (
	`kpi_id` text NOT NULL,
	`period_id` text NOT NULL,
	`level` integer NOT NULL,
	`comment_ct` text,
	`rated_by` text NOT NULL,
	`rated_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`kpi_id`, `period_id`),
	FOREIGN KEY (`kpi_id`) REFERENCES `pilot_kpi`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_kpi_rating_comment_ct" CHECK("pilot_kpi_rating"."comment_ct" IS NULL OR "pilot_kpi_rating"."comment_ct" LIKE 'v1.%'),
	CONSTRAINT "pilot_kpi_rating_created_at" CHECK("pilot_kpi_rating"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_rating_updated_at" CHECK("pilot_kpi_rating"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_rating_version" CHECK("pilot_kpi_rating"."version" >= 1),
	CONSTRAINT "pilot_kpi_rating_rated_at" CHECK("pilot_kpi_rating"."rated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_rating_period_id" CHECK("pilot_kpi_rating"."period_id" GLOB '[0-9][0-9][0-9][0-9]' OR "pilot_kpi_rating"."period_id" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' OR "pilot_kpi_rating"."period_id" GLOB '[0-9][0-9][0-9][0-9]-Q[1-4]' OR "pilot_kpi_rating"."period_id" GLOB '[0-9][0-9][0-9][0-9]-H[1-2]'),
	CONSTRAINT "pilot_kpi_rating_level" CHECK("pilot_kpi_rating"."level" BETWEEN 1 AND 4)
);
--> statement-breakpoint
-- The rebuild defers foreign keys, as 0003 does: PRAGMA foreign_keys does nothing inside a migration's transaction on D1.
PRAGMA defer_foreign_keys = true;--> statement-breakpoint
CREATE TABLE `__new_pilot_kpi_month` (
	`kpi_id` text NOT NULL,
	`month` text NOT NULL,
	`self_ct` text,
	`self_level` integer,
	`self_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`kpi_id`, `month`),
	FOREIGN KEY (`kpi_id`) REFERENCES `pilot_kpi`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_kpi_month_self_ct" CHECK("__new_pilot_kpi_month"."self_ct" IS NULL OR "__new_pilot_kpi_month"."self_ct" LIKE 'v1.%'),
	CONSTRAINT "pilot_kpi_month_created_at" CHECK("__new_pilot_kpi_month"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_month_updated_at" CHECK("__new_pilot_kpi_month"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_month_version" CHECK("__new_pilot_kpi_month"."version" >= 1),
	CONSTRAINT "pilot_kpi_month_self_at" CHECK("__new_pilot_kpi_month"."self_at" IS NULL OR "__new_pilot_kpi_month"."self_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_kpi_month_month" CHECK("__new_pilot_kpi_month"."month" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr("__new_pilot_kpi_month"."month", 6, 2) BETWEEN '01' AND '12'),
	CONSTRAINT "pilot_kpi_month_self_level" CHECK("__new_pilot_kpi_month"."self_level" IS NULL OR "__new_pilot_kpi_month"."self_level" BETWEEN 1 AND 4),
	CONSTRAINT "pilot_kpi_month_self_whole" CHECK(("__new_pilot_kpi_month"."self_ct" IS NULL) = ("__new_pilot_kpi_month"."self_level" IS NULL) AND ("__new_pilot_kpi_month"."self_level" IS NULL) = ("__new_pilot_kpi_month"."self_at" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_pilot_kpi_month`("kpi_id", "month", "self_ct", "self_level", "self_at", "created_at", "updated_at", "version") SELECT "kpi_id", "month", "self_ct", "self_level", "self_at", "created_at", "updated_at", "version" FROM `pilot_kpi_month`;--> statement-breakpoint
DROP TABLE `pilot_kpi_month`;--> statement-breakpoint
ALTER TABLE `__new_pilot_kpi_month` RENAME TO `pilot_kpi_month`;--> statement-breakpoint
-- A KPI's period (decision P9): an added column keeps the table, its rows and its triggers as they are.
ALTER TABLE `pilot_kpi` ADD `period` text DEFAULT 'monthly' NOT NULL CONSTRAINT "pilot_kpi_period" CHECK(`period` IN ('monthly','quarterly','half_yearly','yearly'));
