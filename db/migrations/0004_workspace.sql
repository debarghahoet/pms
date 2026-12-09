CREATE TABLE `ws_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`actor_person_id` text NOT NULL,
	`action` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`actor_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_activity_entity_kind" CHECK("ws_activity"."entity_kind" IN ('objective','key_result','target','meeting','feedback_request','review_cycle','review','person')),
	CONSTRAINT "ws_activity_created_at" CHECK("ws_activity"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_activity_action" CHECK(length("ws_activity"."action") BETWEEN 1 AND 40),
	CONSTRAINT "ws_activity_summary_len" CHECK(length("ws_activity"."summary") <= 300)
);
--> statement-breakpoint
CREATE INDEX `ix_ws_activity_entity` ON `ws_activity` (`entity_kind`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ws_comment` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`author_person_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_comment_entity_kind" CHECK("ws_comment"."entity_kind" IN ('objective')),
	CONSTRAINT "ws_comment_created_at" CHECK("ws_comment"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_comment_deleted_at" CHECK("ws_comment"."deleted_at" IS NULL OR "ws_comment"."deleted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_comment_body" CHECK(length("ws_comment"."body") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE INDEX `ix_ws_comment_entity` ON `ws_comment` (`entity_kind`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ws_feedback_request` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`requested_by_person_id` text NOT NULL,
	`kind` text DEFAULT 'request' NOT NULL,
	`title` text NOT NULL,
	`questions_json` text NOT NULL,
	`due_on` text,
	`anonymity` text NOT NULL,
	`state` text DEFAULT 'open' NOT NULL,
	`released_at` text,
	`released_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`released_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_feedback_request_kind" CHECK("ws_feedback_request"."kind" IN ('request','given')),
	CONSTRAINT "ws_feedback_request_questions_json" CHECK(json_valid("ws_feedback_request"."questions_json")),
	CONSTRAINT "ws_feedback_request_anonymity" CHECK("ws_feedback_request"."anonymity" IN ('anonymous','named')),
	CONSTRAINT "ws_feedback_request_state" CHECK("ws_feedback_request"."state" IN ('open','closed','released')),
	CONSTRAINT "ws_feedback_request_created_at" CHECK("ws_feedback_request"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_request_updated_at" CHECK("ws_feedback_request"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_request_due_on" CHECK("ws_feedback_request"."due_on" IS NULL OR date("ws_feedback_request"."due_on") IS "ws_feedback_request"."due_on"),
	CONSTRAINT "ws_feedback_request_released_at" CHECK("ws_feedback_request"."released_at" IS NULL OR "ws_feedback_request"."released_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_request_title" CHECK(length("ws_feedback_request"."title") BETWEEN 1 AND 200),
	CONSTRAINT "ws_feedback_request_released" CHECK("ws_feedback_request"."state" <> 'released' OR "ws_feedback_request"."released_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_ws_feedback_request_subject` ON `ws_feedback_request` (`subject_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_ws_feedback_request_requested_by` ON `ws_feedback_request` (`requested_by_person_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ws_feedback_reviewer` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`reviewer_person_id` text NOT NULL,
	`relationship` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`answers_ct` text,
	`decline_reason` text,
	`submitted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `ws_feedback_request`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_feedback_reviewer_relationship" CHECK("ws_feedback_reviewer"."relationship" IN ('self','manager','peer','report','other')),
	CONSTRAINT "ws_feedback_reviewer_state" CHECK("ws_feedback_reviewer"."state" IN ('pending','submitted','declined')),
	CONSTRAINT "ws_feedback_reviewer_answers_ct" CHECK("ws_feedback_reviewer"."answers_ct" IS NULL OR "ws_feedback_reviewer"."answers_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_feedback_reviewer_created_at" CHECK("ws_feedback_reviewer"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_reviewer_updated_at" CHECK("ws_feedback_reviewer"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_reviewer_submitted_at" CHECK("ws_feedback_reviewer"."submitted_at" IS NULL OR "ws_feedback_reviewer"."submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_feedback_reviewer_submitted" CHECK("ws_feedback_reviewer"."state" <> 'submitted' OR ("ws_feedback_reviewer"."answers_ct" IS NOT NULL AND "ws_feedback_reviewer"."submitted_at" IS NOT NULL)),
	CONSTRAINT "ws_feedback_reviewer_decline_reason" CHECK("ws_feedback_reviewer"."decline_reason" IS NULL OR length("ws_feedback_reviewer"."decline_reason") <= 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_ws_feedback_reviewer` ON `ws_feedback_reviewer` (`request_id`,`reviewer_person_id`);--> statement-breakpoint
CREATE INDEX `ix_ws_feedback_reviewer_person` ON `ws_feedback_reviewer` (`reviewer_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `ws_invitation` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`email` text NOT NULL,
	`invited_by_person_id` text NOT NULL,
	`invited_at` text NOT NULL,
	`last_sent_at` text,
	`send_state` text NOT NULL,
	`accepted_at` text,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invited_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_invitation_send_state" CHECK("ws_invitation"."send_state" IN ('not_configured','sent','failed')),
	CONSTRAINT "ws_invitation_invited_at" CHECK("ws_invitation"."invited_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_invitation_last_sent_at" CHECK("ws_invitation"."last_sent_at" IS NULL OR "ws_invitation"."last_sent_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_invitation_accepted_at" CHECK("ws_invitation"."accepted_at" IS NULL OR "ws_invitation"."accepted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_invitation_email" CHECK("ws_invitation"."email" = lower("ws_invitation"."email") AND instr("ws_invitation"."email", '@') > 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_ws_invitation_person` ON `ws_invitation` (`person_id`);--> statement-breakpoint
CREATE INDEX `ix_ws_invitation_email` ON `ws_invitation` (`email`);--> statement-breakpoint
CREATE TABLE `ws_key_result` (
	`id` text PRIMARY KEY NOT NULL,
	`objective_id` text NOT NULL,
	`title` text NOT NULL,
	`metric` text NOT NULL,
	`unit` text,
	`start_value` integer DEFAULT 0 NOT NULL,
	`target_value` integer NOT NULL,
	`current_value` integer DEFAULT 0 NOT NULL,
	`weight` integer DEFAULT 1000 NOT NULL,
	`owner_person_id` text NOT NULL,
	`due_on` text,
	`ordinal` integer DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`objective_id`) REFERENCES `ws_objective`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_key_result_metric" CHECK("ws_key_result"."metric" IN ('number','percent','currency','boolean')),
	CONSTRAINT "ws_key_result_state" CHECK("ws_key_result"."state" IN ('active','cancelled')),
	CONSTRAINT "ws_key_result_created_at" CHECK("ws_key_result"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_key_result_updated_at" CHECK("ws_key_result"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_key_result_due_on" CHECK("ws_key_result"."due_on" IS NULL OR date("ws_key_result"."due_on") IS "ws_key_result"."due_on"),
	CONSTRAINT "ws_key_result_title" CHECK(length("ws_key_result"."title") BETWEEN 1 AND 200),
	CONSTRAINT "ws_key_result_unit" CHECK("ws_key_result"."unit" IS NULL OR length("ws_key_result"."unit") BETWEEN 1 AND 20),
	CONSTRAINT "ws_key_result_weight" CHECK("ws_key_result"."weight" > 0)
);
--> statement-breakpoint
CREATE INDEX `ix_ws_key_result_objective` ON `ws_key_result` (`objective_id`,`ordinal`);--> statement-breakpoint
CREATE INDEX `ix_ws_key_result_owner` ON `ws_key_result` (`owner_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `ws_kr_update` (
	`id` text PRIMARY KEY NOT NULL,
	`key_result_id` text NOT NULL,
	`value` integer NOT NULL,
	`status` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`author_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`key_result_id`) REFERENCES `ws_key_result`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_kr_update_status" CHECK("ws_kr_update"."status" IN ('on_track','at_risk','off_track')),
	CONSTRAINT "ws_kr_update_created_at" CHECK("ws_kr_update"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_kr_update_note_len" CHECK(length("ws_kr_update"."note") <= 2000)
);
--> statement-breakpoint
CREATE INDEX `ix_ws_kr_update_key_result` ON `ws_kr_update` (`key_result_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ws_meeting` (
	`id` text PRIMARY KEY NOT NULL,
	`organizer_person_id` text NOT NULL,
	`participant_person_id` text NOT NULL,
	`scheduled_on` text NOT NULL,
	`start_time` text,
	`cadence` text DEFAULT 'none' NOT NULL,
	`series_id` text,
	`state` text DEFAULT 'scheduled' NOT NULL,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organizer_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`participant_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_meeting_cadence" CHECK("ws_meeting"."cadence" IN ('none','weekly','fortnightly','monthly')),
	CONSTRAINT "ws_meeting_state" CHECK("ws_meeting"."state" IN ('scheduled','completed','cancelled')),
	CONSTRAINT "ws_meeting_created_at" CHECK("ws_meeting"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_updated_at" CHECK("ws_meeting"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_scheduled_on" CHECK(date("ws_meeting"."scheduled_on") IS "ws_meeting"."scheduled_on"),
	CONSTRAINT "ws_meeting_completed_at" CHECK("ws_meeting"."completed_at" IS NULL OR "ws_meeting"."completed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_two_people" CHECK("ws_meeting"."organizer_person_id" <> "ws_meeting"."participant_person_id"),
	CONSTRAINT "ws_meeting_start_time" CHECK("ws_meeting"."start_time" IS NULL OR "ws_meeting"."start_time" GLOB '[0-2][0-9]:[0-5][0-9]')
);
--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_organizer` ON `ws_meeting` (`organizer_person_id`,`scheduled_on`);--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_participant` ON `ws_meeting` (`participant_person_id`,`scheduled_on`);--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_series` ON `ws_meeting` (`series_id`,`scheduled_on`);--> statement-breakpoint
CREATE TABLE `ws_meeting_item` (
	`id` text PRIMARY KEY NOT NULL,
	`meeting_id` text NOT NULL,
	`kind` text NOT NULL,
	`text_ct` text NOT NULL,
	`author_person_id` text NOT NULL,
	`owner_person_id` text,
	`due_on` text,
	`done` integer DEFAULT false NOT NULL,
	`ordinal` integer DEFAULT 0 NOT NULL,
	`carried_from_item_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`meeting_id`) REFERENCES `ws_meeting`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`carried_from_item_id`) REFERENCES `ws_meeting_item`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_meeting_item_kind" CHECK("ws_meeting_item"."kind" IN ('talking_point','action_item')),
	CONSTRAINT "ws_meeting_item_text_ct" CHECK("ws_meeting_item"."text_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_meeting_item_done" CHECK("ws_meeting_item"."done" IN (0,1)),
	CONSTRAINT "ws_meeting_item_created_at" CHECK("ws_meeting_item"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_item_updated_at" CHECK("ws_meeting_item"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_item_due_on" CHECK("ws_meeting_item"."due_on" IS NULL OR date("ws_meeting_item"."due_on") IS "ws_meeting_item"."due_on")
);
--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_item_meeting` ON `ws_meeting_item` (`meeting_id`,`kind`,`ordinal`);--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_item_owner` ON `ws_meeting_item` (`owner_person_id`,`done`);--> statement-breakpoint
CREATE TABLE `ws_meeting_note` (
	`id` text PRIMARY KEY NOT NULL,
	`meeting_id` text NOT NULL,
	`author_person_id` text NOT NULL,
	`visibility` text NOT NULL,
	`body_ct` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`meeting_id`) REFERENCES `ws_meeting`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_meeting_note_visibility" CHECK("ws_meeting_note"."visibility" IN ('shared','private')),
	CONSTRAINT "ws_meeting_note_body_ct" CHECK("ws_meeting_note"."body_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_meeting_note_created_at" CHECK("ws_meeting_note"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_meeting_note_updated_at" CHECK("ws_meeting_note"."updated_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE INDEX `ix_ws_meeting_note_meeting` ON `ws_meeting_note` (`meeting_id`,`visibility`,`author_person_id`);--> statement-breakpoint
CREATE TABLE `ws_objective` (
	`id` text PRIMARY KEY NOT NULL,
	`level` text NOT NULL,
	`org_unit_id` text,
	`owner_person_id` text NOT NULL,
	`parent_objective_id` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`period_key` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`status` text DEFAULT 'on_track' NOT NULL,
	`weight` integer DEFAULT 0 NOT NULL,
	`approval_state` text DEFAULT 'not_required' NOT NULL,
	`submitted_at` text,
	`decided_by_person_id` text,
	`decided_at` text,
	`decision_note` text,
	`created_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_objective_id`) REFERENCES `ws_objective`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_objective_level" CHECK("ws_objective"."level" IN ('company','department','individual')),
	CONSTRAINT "ws_objective_state" CHECK("ws_objective"."state" IN ('draft','active','closed','cancelled')),
	CONSTRAINT "ws_objective_status" CHECK("ws_objective"."status" IN ('on_track','at_risk','off_track')),
	CONSTRAINT "ws_objective_approval_state" CHECK("ws_objective"."approval_state" IN ('not_required','draft','submitted','approved','returned')),
	CONSTRAINT "ws_objective_created_at" CHECK("ws_objective"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_objective_updated_at" CHECK("ws_objective"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_objective_period_from" CHECK(date("ws_objective"."period_from") IS "ws_objective"."period_from"),
	CONSTRAINT "ws_objective_period_to" CHECK(date("ws_objective"."period_to") IS "ws_objective"."period_to"),
	CONSTRAINT "ws_objective_submitted_at" CHECK("ws_objective"."submitted_at" IS NULL OR "ws_objective"."submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_objective_decided_at" CHECK("ws_objective"."decided_at" IS NULL OR "ws_objective"."decided_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_objective_weight" CHECK("ws_objective"."weight" BETWEEN 0 AND 100),
	CONSTRAINT "ws_objective_decision_note_len" CHECK("ws_objective"."decision_note" IS NULL OR length("ws_objective"."decision_note") <= 500),
	CONSTRAINT "ws_objective_title" CHECK(length("ws_objective"."title") BETWEEN 1 AND 200),
	CONSTRAINT "ws_objective_description_len" CHECK(length("ws_objective"."description") <= 4000),
	CONSTRAINT "ws_objective_period_key" CHECK(length("ws_objective"."period_key") BETWEEN 1 AND 20),
	CONSTRAINT "ws_objective_period" CHECK("ws_objective"."period_to" >= "ws_objective"."period_from"),
	CONSTRAINT "ws_objective_department" CHECK("ws_objective"."level" <> 'department' OR "ws_objective"."org_unit_id" IS NOT NULL),
	CONSTRAINT "ws_objective_not_own_parent" CHECK("ws_objective"."parent_objective_id" IS NULL OR "ws_objective"."parent_objective_id" <> "ws_objective"."id")
);
--> statement-breakpoint
CREATE INDEX `ix_ws_objective_owner` ON `ws_objective` (`owner_person_id`,`period_key`);--> statement-breakpoint
CREATE INDEX `ix_ws_objective_period` ON `ws_objective` (`period_key`,`level`,`state`);--> statement-breakpoint
CREATE INDEX `ix_ws_objective_unit` ON `ws_objective` (`org_unit_id`,`period_key`);--> statement-breakpoint
CREATE INDEX `ix_ws_objective_parent` ON `ws_objective` (`parent_objective_id`);--> statement-breakpoint
CREATE INDEX `ix_ws_objective_approval` ON `ws_objective` (`approval_state`,`owner_person_id`);--> statement-breakpoint
CREATE TABLE `ws_pref` (
	`person_id` text NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`person_id`, `key`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_pref_value_json" CHECK(json_valid("ws_pref"."value_json")),
	CONSTRAINT "ws_pref_updated_at" CHECK("ws_pref"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_pref_key" CHECK(length("ws_pref"."key") BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE `ws_review` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`manager_person_id` text,
	`self_ct` text,
	`self_submitted_at` text,
	`manager_ct` text,
	`manager_submitted_at` text,
	`proposed_grade` text,
	`final_grade` text,
	`proposed_potential` text,
	`final_potential` text,
	`promotion_recommended` integer DEFAULT false NOT NULL,
	`promotion_note_ct` text,
	`calibration_note_ct` text,
	`published_at` text,
	`acknowledged_at` text,
	`ack_note_ct` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `ws_review_cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_review_self_ct" CHECK("ws_review"."self_ct" IS NULL OR "ws_review"."self_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_review_manager_ct" CHECK("ws_review"."manager_ct" IS NULL OR "ws_review"."manager_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_review_proposed_potential" CHECK("ws_review"."proposed_potential" IS NULL OR "ws_review"."proposed_potential" IN ('low','medium','high')),
	CONSTRAINT "ws_review_final_potential" CHECK("ws_review"."final_potential" IS NULL OR "ws_review"."final_potential" IN ('low','medium','high')),
	CONSTRAINT "ws_review_promotion_recommended" CHECK("ws_review"."promotion_recommended" IN (0,1)),
	CONSTRAINT "ws_review_promotion_note_ct" CHECK("ws_review"."promotion_note_ct" IS NULL OR "ws_review"."promotion_note_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_review_calibration_note_ct" CHECK("ws_review"."calibration_note_ct" IS NULL OR "ws_review"."calibration_note_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_review_ack_note_ct" CHECK("ws_review"."ack_note_ct" IS NULL OR "ws_review"."ack_note_ct" LIKE 'v1.%'),
	CONSTRAINT "ws_review_created_at" CHECK("ws_review"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_updated_at" CHECK("ws_review"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_self_submitted_at" CHECK("ws_review"."self_submitted_at" IS NULL OR "ws_review"."self_submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_manager_submitted_at" CHECK("ws_review"."manager_submitted_at" IS NULL OR "ws_review"."manager_submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_published_at" CHECK("ws_review"."published_at" IS NULL OR "ws_review"."published_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_acknowledged_at" CHECK("ws_review"."acknowledged_at" IS NULL OR "ws_review"."acknowledged_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_not_own_manager" CHECK("ws_review"."manager_person_id" IS NULL OR "ws_review"."manager_person_id" <> "ws_review"."subject_person_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_ws_review_subject` ON `ws_review` (`cycle_id`,`subject_person_id`);--> statement-breakpoint
CREATE INDEX `ix_ws_review_manager` ON `ws_review` (`manager_person_id`,`cycle_id`);--> statement-breakpoint
CREATE INDEX `ix_ws_review_person` ON `ws_review` (`subject_person_id`,`published_at`);--> statement-breakpoint
CREATE TABLE `ws_review_cycle` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`self_due_on` text,
	`manager_due_on` text,
	`grade_scale_json` text NOT NULL,
	`questions_json` text NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`created_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`created_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_review_cycle_grade_scale_json" CHECK(json_valid("ws_review_cycle"."grade_scale_json")),
	CONSTRAINT "ws_review_cycle_questions_json" CHECK(json_valid("ws_review_cycle"."questions_json")),
	CONSTRAINT "ws_review_cycle_state" CHECK("ws_review_cycle"."state" IN ('draft','self_review','manager_review','calibration','published','closed')),
	CONSTRAINT "ws_review_cycle_created_at" CHECK("ws_review_cycle"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_cycle_updated_at" CHECK("ws_review_cycle"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_review_cycle_period_from" CHECK(date("ws_review_cycle"."period_from") IS "ws_review_cycle"."period_from"),
	CONSTRAINT "ws_review_cycle_period_to" CHECK(date("ws_review_cycle"."period_to") IS "ws_review_cycle"."period_to"),
	CONSTRAINT "ws_review_cycle_self_due_on" CHECK("ws_review_cycle"."self_due_on" IS NULL OR date("ws_review_cycle"."self_due_on") IS "ws_review_cycle"."self_due_on"),
	CONSTRAINT "ws_review_cycle_manager_due_on" CHECK("ws_review_cycle"."manager_due_on" IS NULL OR date("ws_review_cycle"."manager_due_on") IS "ws_review_cycle"."manager_due_on"),
	CONSTRAINT "ws_review_cycle_name" CHECK(length("ws_review_cycle"."name") BETWEEN 1 AND 120),
	CONSTRAINT "ws_review_cycle_period" CHECK("ws_review_cycle"."period_to" >= "ws_review_cycle"."period_from")
);
--> statement-breakpoint
CREATE INDEX `ix_ws_review_cycle_state` ON `ws_review_cycle` (`state`,`period_from`);--> statement-breakpoint
CREATE TABLE `ws_setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_by_person_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`updated_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_setting_value_json" CHECK(json_valid("ws_setting"."value_json")),
	CONSTRAINT "ws_setting_updated_at" CHECK("ws_setting"."updated_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE TABLE `ws_target` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`metric_name` text NOT NULL,
	`unit` text NOT NULL,
	`direction` text NOT NULL,
	`aggregation` text NOT NULL,
	`cadence` text NOT NULL,
	`period_label` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`target_value` integer NOT NULL,
	`set_by_person_id` text NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_target_unit" CHECK("ws_target"."unit" IN ('number','currency','percent')),
	CONSTRAINT "ws_target_direction" CHECK("ws_target"."direction" IN ('higher','lower')),
	CONSTRAINT "ws_target_aggregation" CHECK("ws_target"."aggregation" IN ('sum','latest','average')),
	CONSTRAINT "ws_target_cadence" CHECK("ws_target"."cadence" IN ('daily','weekly','monthly')),
	CONSTRAINT "ws_target_state" CHECK("ws_target"."state" IN ('active','archived')),
	CONSTRAINT "ws_target_created_at" CHECK("ws_target"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_target_updated_at" CHECK("ws_target"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_target_period_from" CHECK(date("ws_target"."period_from") IS "ws_target"."period_from"),
	CONSTRAINT "ws_target_period_to" CHECK(date("ws_target"."period_to") IS "ws_target"."period_to"),
	CONSTRAINT "ws_target_metric_name" CHECK(length("ws_target"."metric_name") BETWEEN 1 AND 120),
	CONSTRAINT "ws_target_period_label" CHECK(length("ws_target"."period_label") BETWEEN 1 AND 40),
	CONSTRAINT "ws_target_period" CHECK("ws_target"."period_to" >= "ws_target"."period_from")
);
--> statement-breakpoint
CREATE INDEX `ix_ws_target_subject` ON `ws_target` (`subject_person_id`,`state`,`period_from`);--> statement-breakpoint
CREATE INDEX `ix_ws_target_set_by` ON `ws_target` (`set_by_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `ws_target_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`target_id` text NOT NULL,
	`entry_on` text NOT NULL,
	`value` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`entered_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`target_id`) REFERENCES `ws_target`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entered_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_target_entry_created_at" CHECK("ws_target_entry"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_target_entry_updated_at" CHECK("ws_target_entry"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_target_entry_entry_on" CHECK(date("ws_target_entry"."entry_on") IS "ws_target_entry"."entry_on"),
	CONSTRAINT "ws_target_entry_note_len" CHECK(length("ws_target_entry"."note") <= 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_ws_target_entry_day` ON `ws_target_entry` (`target_id`,`entry_on`);--> statement-breakpoint
CREATE TABLE `ws_view_as` (
	`session_id_hash` text PRIMARY KEY NOT NULL,
	`admin_person_id` text NOT NULL,
	`target_person_id` text NOT NULL,
	`reason` text NOT NULL,
	`started_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`admin_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ws_view_as_started_at" CHECK("ws_view_as"."started_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_view_as_expires_at" CHECK("ws_view_as"."expires_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_view_as_ended_at" CHECK("ws_view_as"."ended_at" IS NULL OR "ws_view_as"."ended_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "ws_view_as_reason" CHECK(length("ws_view_as"."reason") BETWEEN 5 AND 300),
	CONSTRAINT "ws_view_as_not_self" CHECK("ws_view_as"."admin_person_id" <> "ws_view_as"."target_person_id"),
	CONSTRAINT "ws_view_as_expires" CHECK("ws_view_as"."expires_at" > "ws_view_as"."started_at")
);
--> statement-breakpoint
CREATE INDEX `ix_ws_view_as_admin` ON `ws_view_as` (`admin_person_id`,`started_at`);
--> statement-breakpoint
-- Workspace defaults (docs/dev/workspace.md): the grade scale, best first, and the default question sets. An admin
-- may change them later, so each is inserted only when absent. Ratings are 1 to 5, 5 the best. Each grade has a
-- performance band (low, medium or high) and the share of people expected to get it, a whole percent: 100 in all.
INSERT OR IGNORE INTO `ws_setting` (`key`, `value_json`, `updated_by_person_id`, `updated_at`) VALUES ('grade_scale', '[{"key":"outstanding","label":"Outstanding","description":"Results and conduct well beyond what the role asks, sustained through the period.","band":"high","expectedShare":10},{"key":"exceeds","label":"Exceeds expectations","description":"Delivered more than was agreed, or to a higher standard, on most goals.","band":"high","expectedShare":20},{"key":"meets","label":"Meets expectations","description":"Delivered what was agreed, to the standard the role asks.","band":"medium","expectedShare":50},{"key":"partially_meets","label":"Partially meets expectations","description":"Delivered some of what was agreed, with specific gaps to close next period.","band":"low","expectedShare":15},{"key":"needs_improvement","label":"Needs improvement","description":"Fell short on most of what was agreed. A written plan follows.","band":"low","expectedShare":5}]', NULL, '2026-12-09T00:00:00.000Z');
--> statement-breakpoint
INSERT OR IGNORE INTO `ws_setting` (`key`, `value_json`, `updated_by_person_id`, `updated_at`) VALUES ('feedback_questions', '[{"id":"delivers","kind":"rating","text":"Delivers what they commit to, on time and to a good standard.","required":true},{"id":"collaborates","kind":"rating","text":"Works well with others and makes the people around them more effective.","required":true},{"id":"communicates","kind":"rating","text":"Communicates clearly, listens, and keeps people informed.","required":true},{"id":"owns","kind":"rating","text":"Takes ownership, including when things go wrong.","required":true},{"id":"keep_doing","kind":"text","text":"What should this person keep doing? Give one or two examples.","required":true},{"id":"do_differently","kind":"text","text":"What is one thing they could do differently to be more effective?","required":false}]', NULL, '2026-12-09T00:00:00.000Z');
--> statement-breakpoint
INSERT OR IGNORE INTO `ws_setting` (`key`, `value_json`, `updated_by_person_id`, `updated_at`) VALUES ('review_questions', '[{"id":"results","kind":"text","text":"What were the most important results in this period?","required":true},{"id":"goals_met","kind":"rating","text":"Overall, how far were the goals for this period met?","required":true},{"id":"learned","kind":"text","text":"What went less well, and what was learned from it?","required":true},{"id":"next_focus","kind":"text","text":"What should the focus be in the next period?","required":false}]', NULL, '2026-12-09T00:00:00.000Z');
--> statement-breakpoint
-- The singleton rows a database without the seed lacks: the system starts in normal mode with writes allowed.
INSERT OR IGNORE INTO `access_mode` (`id`, `mode`, `created_at`, `updated_at`) VALUES (1, 'normal', '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z');
--> statement-breakpoint
INSERT OR IGNORE INTO `maintenance_mode` (`id`, `writes_frozen`, `created_at`, `updated_at`) VALUES (1, 0, '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z');
