CREATE TABLE `org_ancestor` (
	`ancestor_id` text NOT NULL,
	`descendant_id` text NOT NULL,
	`depth` integer NOT NULL,
	PRIMARY KEY(`ancestor_id`, `descendant_id`),
	FOREIGN KEY (`ancestor_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`descendant_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "org_ancestor_depth" CHECK("org_ancestor"."depth" >= 0),
	CONSTRAINT "org_ancestor_self" CHECK(("org_ancestor"."depth" = 0) = ("org_ancestor"."ancestor_id" = "org_ancestor"."descendant_id"))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_org_ancestor_desc` ON `org_ancestor` (`descendant_id`,`depth`);--> statement-breakpoint
CREATE TABLE `org_unit` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`hr_system_id` text,
	`source` text NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "org_unit_kind" CHECK("org_unit"."kind" IN ('company','department','pod')),
	CONSTRAINT "org_unit_source" CHECK("org_unit"."source" IN ('load','app')),
	CONSTRAINT "org_unit_archived" CHECK("org_unit"."archived" IN (0,1)),
	CONSTRAINT "org_unit_created_at" CHECK("org_unit"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "org_unit_updated_at" CHECK("org_unit"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "org_unit_version" CHECK("org_unit"."version" >= 1),
	CONSTRAINT "org_unit_name" CHECK(length("org_unit"."name") BETWEEN 1 AND 120),
	CONSTRAINT "org_unit_pod_is_app" CHECK("org_unit"."kind" <> 'pod' OR "org_unit"."source" = 'app'),
	CONSTRAINT "org_unit_parent" CHECK("org_unit"."kind" = 'company' OR "org_unit"."parent_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_org_unit_hr_system_id` ON `org_unit` (`hr_system_id`);--> statement-breakpoint
CREATE INDEX `ix_org_unit_parent` ON `org_unit` (`parent_id`,`kind`);--> statement-breakpoint
CREATE TABLE `person` (
	`id` text PRIMARY KEY NOT NULL,
	`hr_system_id` text,
	`employee_number` text,
	`work_email` text NOT NULL,
	`display_name` text NOT NULL,
	`designation` text,
	`designation_key` text,
	`department_id` text,
	`employment_type` text NOT NULL,
	`joined_on` text,
	`exited_on` text,
	`on_notice_since` text,
	`status` text NOT NULL,
	`suspended` integer DEFAULT false NOT NULL,
	`source_hash` text,
	`created_via` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "person_employment_type" CHECK("person"."employment_type" IN ('employee','intern','contract','unknown')),
	CONSTRAINT "person_status" CHECK("person"."status" IN ('pre_joining','active','on_notice','exited')),
	CONSTRAINT "person_suspended" CHECK("person"."suspended" IN (0,1)),
	CONSTRAINT "person_created_via" CHECK("person"."created_via" IN ('load','manager','hr','bootstrap')),
	CONSTRAINT "person_created_at" CHECK("person"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "person_updated_at" CHECK("person"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "person_version" CHECK("person"."version" >= 1),
	CONSTRAINT "person_work_email" CHECK("person"."work_email" = lower("person"."work_email") AND instr("person"."work_email", '@') > 1),
	CONSTRAINT "person_display_name" CHECK(length("person"."display_name") BETWEEN 1 AND 120),
	CONSTRAINT "person_joined_on" CHECK("person"."joined_on" IS NULL OR date("person"."joined_on") IS "person"."joined_on"),
	CONSTRAINT "person_exited_on" CHECK("person"."exited_on" IS NULL OR date("person"."exited_on") IS "person"."exited_on"),
	CONSTRAINT "person_on_notice_since" CHECK("person"."on_notice_since" IS NULL OR date("person"."on_notice_since") IS "person"."on_notice_since"),
	CONSTRAINT "person_exited" CHECK("person"."status" <> 'exited' OR "person"."exited_on" IS NOT NULL),
	CONSTRAINT "person_on_notice" CHECK("person"."status" <> 'on_notice' OR "person"."on_notice_since" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_person_hr_system_id` ON `person` (`hr_system_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_person_employee_number` ON `person` (`employee_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_person_email` ON `person` (`work_email`);--> statement-breakpoint
CREATE INDEX `ix_person_department` ON `person` (`department_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_person_name` ON `person` (`display_name`);--> statement-breakpoint
CREATE TABLE `batch_guard` (
	`code` text,
	CONSTRAINT "guard_failed" CHECK("batch_guard"."code" IS NULL)
);
--> statement-breakpoint
CREATE TABLE `data_key` (
	`key_id` text PRIMARY KEY NOT NULL,
	`fy_start` text NOT NULL,
	`wrapped_dek` text NOT NULL,
	`kek_id` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "data_key_state" CHECK("data_key"."state" IN ('active','decrypt_only','destroyed')),
	CONSTRAINT "data_key_created_at" CHECK("data_key"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "data_key_updated_at" CHECK("data_key"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "data_key_version" CHECK("data_key"."version" >= 1),
	CONSTRAINT "data_key_key_id" CHECK("data_key"."key_id" GLOB 'dk[0-9][0-9][0-9][0-9]*'),
	CONSTRAINT "data_key_fy_start" CHECK(date("data_key"."fy_start") IS "data_key"."fy_start")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_data_key_active` ON `data_key` (`state`) WHERE "data_key"."state" = 'active';--> statement-breakpoint
CREATE TABLE `maintenance_mode` (
	`id` integer PRIMARY KEY NOT NULL,
	`writes_frozen` integer DEFAULT false NOT NULL,
	`notice_from` text,
	`notice_to` text,
	`notice_code` text,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "maintenance_mode_writes_frozen" CHECK("maintenance_mode"."writes_frozen" IN (0,1)),
	CONSTRAINT "maintenance_mode_created_at" CHECK("maintenance_mode"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "maintenance_mode_updated_at" CHECK("maintenance_mode"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "maintenance_mode_version" CHECK("maintenance_mode"."version" >= 1),
	CONSTRAINT "maintenance_mode_one_row" CHECK("maintenance_mode"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `pause_window` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`from_at` text NOT NULL,
	`to_at` text,
	`resolved_at` text,
	`resolved_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`resolved_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pause_window_kind" CHECK("pause_window"."kind" IN ('quota','maintenance','incident')),
	CONSTRAINT "pause_window_created_at" CHECK("pause_window"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pause_window_updated_at" CHECK("pause_window"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pause_window_version" CHECK("pause_window"."version" >= 1),
	CONSTRAINT "pause_window_order" CHECK("pause_window"."to_at" IS NULL OR "pause_window"."to_at" > "pause_window"."from_at")
);
--> statement-breakpoint
CREATE INDEX `ix_pause_window_open` ON `pause_window` (`resolved_at`,`from_at`);--> statement-breakpoint
CREATE TABLE `quota_status` (
	`day_utc` text PRIMARY KEY NOT NULL,
	`requests` integer DEFAULT 0 NOT NULL,
	`rows_read` integer DEFAULT 0 NOT NULL,
	`rows_written` integer DEFAULT 0 NOT NULL,
	`db_bytes` integer DEFAULT 0 NOT NULL,
	`bulk_paused` integer DEFAULT false NOT NULL,
	`exhausted_at` text,
	`measured_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "quota_status_bulk_paused" CHECK("quota_status"."bulk_paused" IN (0,1)),
	CONSTRAINT "quota_status_day_utc" CHECK(date("quota_status"."day_utc") IS "quota_status"."day_utc")
) WITHOUT ROWID;
