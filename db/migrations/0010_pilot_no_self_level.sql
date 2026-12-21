-- The rebuilds defer foreign keys, as 0003 and 0008 do: PRAGMA foreign_keys does nothing inside a migration's transaction on D1.
-- Since 21 Dec the person gives no level: a note needs only its text and time, a submitted self feedback only its answers. `self_level` stays, nullable, for old rows.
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
	CONSTRAINT "pilot_kpi_month_self_whole" CHECK(("__new_pilot_kpi_month"."self_ct" IS NULL) = ("__new_pilot_kpi_month"."self_at" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_pilot_kpi_month`("kpi_id", "month", "self_ct", "self_level", "self_at", "created_at", "updated_at", "version") SELECT "kpi_id", "month", "self_ct", "self_level", "self_at", "created_at", "updated_at", "version" FROM `pilot_kpi_month`;--> statement-breakpoint
DROP TABLE `pilot_kpi_month`;--> statement-breakpoint
ALTER TABLE `__new_pilot_kpi_month` RENAME TO `pilot_kpi_month`;--> statement-breakpoint
CREATE TABLE `__new_pilot_self_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`requested_by` text,
	`request_note_ct` text,
	`requested_at` text,
	`state` text NOT NULL,
	`answers_ct` text,
	`self_level` integer,
	`submitted_at` text,
	`reply_ct` text,
	`replied_by` text,
	`replied_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`replied_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_self_feedback_request_note_ct" CHECK("__new_pilot_self_feedback"."request_note_ct" IS NULL OR "__new_pilot_self_feedback"."request_note_ct" LIKE 'v1.%'),
	CONSTRAINT "pilot_self_feedback_state" CHECK("__new_pilot_self_feedback"."state" IN ('requested','submitted','cancelled')),
	CONSTRAINT "pilot_self_feedback_answers_ct" CHECK("__new_pilot_self_feedback"."answers_ct" IS NULL OR "__new_pilot_self_feedback"."answers_ct" LIKE 'v1.%'),
	CONSTRAINT "pilot_self_feedback_reply_ct" CHECK("__new_pilot_self_feedback"."reply_ct" IS NULL OR "__new_pilot_self_feedback"."reply_ct" LIKE 'v1.%'),
	CONSTRAINT "pilot_self_feedback_created_at" CHECK("__new_pilot_self_feedback"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_self_feedback_updated_at" CHECK("__new_pilot_self_feedback"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_self_feedback_version" CHECK("__new_pilot_self_feedback"."version" >= 1),
	CONSTRAINT "pilot_self_feedback_requested_at" CHECK("__new_pilot_self_feedback"."requested_at" IS NULL OR "__new_pilot_self_feedback"."requested_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_self_feedback_submitted_at" CHECK("__new_pilot_self_feedback"."submitted_at" IS NULL OR "__new_pilot_self_feedback"."submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_self_feedback_replied_at" CHECK("__new_pilot_self_feedback"."replied_at" IS NULL OR "__new_pilot_self_feedback"."replied_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_self_feedback_level" CHECK("__new_pilot_self_feedback"."self_level" IS NULL OR "__new_pilot_self_feedback"."self_level" BETWEEN 1 AND 4),
	CONSTRAINT "pilot_self_feedback_submitted" CHECK("__new_pilot_self_feedback"."state" <> 'submitted' OR ("__new_pilot_self_feedback"."answers_ct" IS NOT NULL AND "__new_pilot_self_feedback"."submitted_at" IS NOT NULL)),
	CONSTRAINT "pilot_self_feedback_requested" CHECK("__new_pilot_self_feedback"."state" <> 'requested' OR ("__new_pilot_self_feedback"."requested_by" IS NOT NULL AND "__new_pilot_self_feedback"."requested_at" IS NOT NULL)),
	CONSTRAINT "pilot_self_feedback_reply_whole" CHECK(("__new_pilot_self_feedback"."reply_ct" IS NULL) = ("__new_pilot_self_feedback"."replied_by" IS NULL) AND ("__new_pilot_self_feedback"."reply_ct" IS NULL) = ("__new_pilot_self_feedback"."replied_at" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_pilot_self_feedback`("id", "person_id", "requested_by", "request_note_ct", "requested_at", "state", "answers_ct", "self_level", "submitted_at", "reply_ct", "replied_by", "replied_at", "created_at", "updated_at", "version") SELECT "id", "person_id", "requested_by", "request_note_ct", "requested_at", "state", "answers_ct", "self_level", "submitted_at", "reply_ct", "replied_by", "replied_at", "created_at", "updated_at", "version" FROM `pilot_self_feedback`;--> statement-breakpoint
DROP TABLE `pilot_self_feedback`;--> statement-breakpoint
ALTER TABLE `__new_pilot_self_feedback` RENAME TO `pilot_self_feedback`;--> statement-breakpoint
CREATE INDEX `ix_pilot_self_feedback_person` ON `pilot_self_feedback` (`person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_pilot_self_feedback_requested_by` ON `pilot_self_feedback` (`requested_by`,`state`);