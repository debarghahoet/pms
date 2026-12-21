CREATE TABLE `pilot_keka_event` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`hr_system_id` text,
	`status` text NOT NULL,
	`summary` text NOT NULL,
	`details_json` text DEFAULT '{}' NOT NULL,
	`received_at` text NOT NULL,
	`processed_at` text,
	CONSTRAINT "pilot_keka_event_status" CHECK("pilot_keka_event"."status" IN ('applied','skipped_override','needs_review','failed')),
	CONSTRAINT "pilot_keka_event_details_json" CHECK(json_valid("pilot_keka_event"."details_json")),
	CONSTRAINT "pilot_keka_event_received_at" CHECK("pilot_keka_event"."received_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_keka_event_processed_at" CHECK("pilot_keka_event"."processed_at" IS NULL OR "pilot_keka_event"."processed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_keka_event_summary" CHECK(length("pilot_keka_event"."summary") <= 300)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_pilot_keka_event_id` ON `pilot_keka_event` (`event_id`);--> statement-breakpoint
CREATE INDEX `ix_pilot_keka_event_status` ON `pilot_keka_event` (`status`,`received_at`);--> statement-breakpoint
CREATE TABLE `pilot_org_override` (
	`person_id` text NOT NULL,
	`field` text NOT NULL,
	`set_by` text NOT NULL,
	`set_at` text NOT NULL,
	`reason` text,
	`keka_value` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`person_id`, `field`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_org_override_field" CHECK("pilot_org_override"."field" IN ('manager','department','pod','position','designation')),
	CONSTRAINT "pilot_org_override_created_at" CHECK("pilot_org_override"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_org_override_updated_at" CHECK("pilot_org_override"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_org_override_version" CHECK("pilot_org_override"."version" >= 1),
	CONSTRAINT "pilot_org_override_set_at" CHECK("pilot_org_override"."set_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_org_override_reason" CHECK("pilot_org_override"."reason" IS NULL OR length("pilot_org_override"."reason") <= 200)
);
--> statement-breakpoint
CREATE TABLE `pilot_position` (
	`id` text PRIMARY KEY NOT NULL,
	`department_id` text NOT NULL,
	`name` text NOT NULL,
	`tier` integer DEFAULT 2 NOT NULL,
	`description` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_position_metadata_json" CHECK(json_valid("pilot_position"."metadata_json")),
	CONSTRAINT "pilot_position_archived" CHECK("pilot_position"."archived" IN (0,1)),
	CONSTRAINT "pilot_position_created_at" CHECK("pilot_position"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_position_updated_at" CHECK("pilot_position"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_position_version" CHECK("pilot_position"."version" >= 1),
	CONSTRAINT "pilot_position_name" CHECK(length("pilot_position"."name") BETWEEN 1 AND 80),
	CONSTRAINT "pilot_position_tier" CHECK("pilot_position"."tier" BETWEEN 1 AND 20),
	CONSTRAINT "pilot_position_desc" CHECK("pilot_position"."description" IS NULL OR length("pilot_position"."description") <= 300)
);
--> statement-breakpoint
CREATE INDEX `ix_pilot_position_dept` ON `pilot_position` (`department_id`,`archived`,`tier`);--> statement-breakpoint
CREATE TABLE `pilot_position_assignment` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`department_id` text NOT NULL,
	`org_unit_id` text,
	`position_id` text NOT NULL,
	`source` text DEFAULT 'app' NOT NULL,
	`is_override` integer DEFAULT false NOT NULL,
	`override_by` text,
	`override_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`position_id`) REFERENCES `pilot_position`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`override_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pilot_position_assignment_source" CHECK("pilot_position_assignment"."source" IN ('app','keka')),
	CONSTRAINT "pilot_position_assignment_is_override" CHECK("pilot_position_assignment"."is_override" IN (0,1)),
	CONSTRAINT "pilot_position_assignment_created_at" CHECK("pilot_position_assignment"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_position_assignment_updated_at" CHECK("pilot_position_assignment"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "pilot_position_assignment_version" CHECK("pilot_position_assignment"."version" >= 1),
	CONSTRAINT "pilot_position_assignment_override_at" CHECK("pilot_position_assignment"."override_at" IS NULL OR "pilot_position_assignment"."override_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_pilot_pos_assign_person_dept` ON `pilot_position_assignment` (`person_id`,`department_id`);--> statement-breakpoint
CREATE INDEX `ix_pilot_pos_assign_position` ON `pilot_position_assignment` (`position_id`);--> statement-breakpoint
CREATE INDEX `ix_pilot_pos_assign_unit` ON `pilot_position_assignment` (`org_unit_id`);