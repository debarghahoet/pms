CREATE TABLE `access_mode` (
	`id` integer PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`reason_code` text,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "access_mode_mode" CHECK("access_mode"."mode" IN ('normal','read_only','locked')),
	CONSTRAINT "access_mode_created_at" CHECK("access_mode"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "access_mode_updated_at" CHECK("access_mode"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "access_mode_version" CHECK("access_mode"."version" >= 1),
	CONSTRAINT "access_mode_one_row" CHECK("access_mode"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `approval` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target_id` text NOT NULL,
	`subject_person_id` text,
	`requested_by_person_id` text NOT NULL,
	`approver_roles_json` text NOT NULL,
	`approvals_needed` integer NOT NULL,
	`first_approver_person_id` text,
	`first_approved_at` text,
	`first_approver_slot` text,
	`first_approver_standin` integer DEFAULT false NOT NULL,
	`second_approver_person_id` text,
	`second_approved_at` text,
	`second_approver_slot` text,
	`second_approver_standin` integer DEFAULT false NOT NULL,
	`state` text NOT NULL,
	`decided_reason_code` text,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`first_approver_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`second_approver_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "approval_kind" CHECK("approval"."kind" IN ('role_grant','case_grant','case_extend','break_glass','programme_widen','population_change','rebind','domain_allow_list','company_settings','people_load')),
	CONSTRAINT "approval_approver_roles_json" CHECK(json_valid("approval"."approver_roles_json")),
	CONSTRAINT "approval_first_approver_slot" CHECK("approval"."first_approver_slot" IS NULL OR "approval"."first_approver_slot" IN ('hr_sponsor','department_head','tech_lead','hr_admin','system_admin','leadership')),
	CONSTRAINT "approval_first_approver_standin" CHECK("approval"."first_approver_standin" IN (0,1)),
	CONSTRAINT "approval_second_approver_slot" CHECK("approval"."second_approver_slot" IS NULL OR "approval"."second_approver_slot" IN ('hr_sponsor','department_head','tech_lead','hr_admin','system_admin','leadership')),
	CONSTRAINT "approval_second_approver_standin" CHECK("approval"."second_approver_standin" IN (0,1)),
	CONSTRAINT "approval_state" CHECK("approval"."state" IN ('pending','approved','rejected','withdrawn','expired')),
	CONSTRAINT "approval_created_at" CHECK("approval"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "approval_updated_at" CHECK("approval"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "approval_version" CHECK("approval"."version" >= 1),
	CONSTRAINT "approval_approvals_needed" CHECK("approval"."approvals_needed" IN (1,2)),
	CONSTRAINT "approval_first_approved_at" CHECK("approval"."first_approved_at" IS NULL OR "approval"."first_approved_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "approval_second_approved_at" CHECK("approval"."second_approved_at" IS NULL OR "approval"."second_approved_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "approval_first_approver" CHECK("approval"."first_approver_person_id" IS NULL OR "approval"."first_approver_person_id" NOT IN ("approval"."requested_by_person_id", COALESCE("approval"."subject_person_id", ''))),
	CONSTRAINT "approval_second_approver" CHECK("approval"."second_approver_person_id" IS NULL OR "approval"."second_approver_person_id" NOT IN
        ("approval"."requested_by_person_id", "approval"."first_approver_person_id", COALESCE("approval"."subject_person_id", ''))),
	CONSTRAINT "approval_case_two" CHECK("approval"."kind" NOT IN ('case_grant','case_extend') OR "approval"."approvals_needed" = 2),
	CONSTRAINT "approval_case_first_slot" CHECK("approval"."kind" NOT IN ('case_grant','case_extend') OR "approval"."first_approver_slot" IS NULL
        OR "approval"."first_approver_slot" IN ('hr_sponsor','department_head')),
	CONSTRAINT "approval_case_second_slot" CHECK("approval"."kind" NOT IN ('case_grant','case_extend') OR "approval"."second_approver_slot" IS NULL
        OR "approval"."second_approver_slot" IN ('hr_sponsor','department_head')),
	CONSTRAINT "approval_slots_differ" CHECK("approval"."first_approver_slot" IS NULL OR "approval"."second_approver_slot" IS NULL OR "approval"."first_approver_slot" <> "approval"."second_approver_slot")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_approval_pending` ON `approval` (`kind`,`target_id`) WHERE "approval"."state" = 'pending';--> statement-breakpoint
CREATE INDEX `ix_approval_state` ON `approval` (`state`,`kind`,`created_at`);--> statement-breakpoint
CREATE TABLE `break_glass_grant` (
	`id` text PRIMARY KEY NOT NULL,
	`requester_person_id` text NOT NULL,
	`justification_ct` text NOT NULL,
	`scope_json` text NOT NULL,
	`mode` text NOT NULL,
	`approval_id` text,
	`state` text NOT NULL,
	`starts_at` text,
	`expires_at` text,
	`disclosure_due_on` text,
	`deferred_until` text,
	`disclosed_at` text,
	`reviewed_at` text,
	`reviewed_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`requester_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "break_glass_grant_justification_ct" CHECK("break_glass_grant"."justification_ct" LIKE 'v1.%'),
	CONSTRAINT "break_glass_grant_scope_json" CHECK(json_valid("break_glass_grant"."scope_json")),
	CONSTRAINT "break_glass_grant_mode" CHECK("break_glass_grant"."mode" IN ('read','repair')),
	CONSTRAINT "break_glass_grant_state" CHECK("break_glass_grant"."state" IN ('requested','rejected','active','expired','closed')),
	CONSTRAINT "break_glass_grant_created_at" CHECK("break_glass_grant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_updated_at" CHECK("break_glass_grant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_version" CHECK("break_glass_grant"."version" >= 1),
	CONSTRAINT "break_glass_grant_starts_at" CHECK("break_glass_grant"."starts_at" IS NULL OR "break_glass_grant"."starts_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_expires_at" CHECK("break_glass_grant"."expires_at" IS NULL OR "break_glass_grant"."expires_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_deferred_until" CHECK("break_glass_grant"."deferred_until" IS NULL OR date("break_glass_grant"."deferred_until") IS "break_glass_grant"."deferred_until"),
	CONSTRAINT "break_glass_grant_disclosed_at" CHECK("break_glass_grant"."disclosed_at" IS NULL OR "break_glass_grant"."disclosed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_reviewed_at" CHECK("break_glass_grant"."reviewed_at" IS NULL OR "break_glass_grant"."reviewed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "break_glass_grant_four_hours" CHECK("break_glass_grant"."expires_at" IS NULL OR "break_glass_grant"."starts_at" IS NULL OR julianday("break_glass_grant"."expires_at") - julianday("break_glass_grant"."starts_at") <= 4.0 / 24)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_break_glass_active` ON `break_glass_grant` (`requester_person_id`) WHERE "break_glass_grant"."state" = 'active';--> statement-breakpoint
CREATE INDEX `ix_break_glass_state` ON `break_glass_grant` (`state`,`disclosure_due_on`);--> statement-breakpoint
CREATE TABLE `case_grant` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`requester_person_id` text NOT NULL,
	`reason_category` text NOT NULL,
	`justification_ct` text NOT NULL,
	`record_types_json` text NOT NULL,
	`range_from` text NOT NULL,
	`range_to` text NOT NULL,
	`earlier_period` integer DEFAULT false NOT NULL,
	`approval_id` text,
	`dept_head_person_id` text,
	`state` text NOT NULL,
	`activated_at` text,
	`expires_at` text,
	`outcome_code` text,
	`subject_notified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requester_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dept_head_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "case_grant_reason_category" CHECK("case_grant"."reason_category" IN ('performance_improvement_evidence','grievance_or_complaint','legal_or_regulatory','data_principal_request')),
	CONSTRAINT "case_grant_justification_ct" CHECK("case_grant"."justification_ct" LIKE 'v1.%'),
	CONSTRAINT "case_grant_record_types_json" CHECK(json_valid("case_grant"."record_types_json")),
	CONSTRAINT "case_grant_earlier_period" CHECK("case_grant"."earlier_period" IN (0,1)),
	CONSTRAINT "case_grant_state" CHECK("case_grant"."state" IN ('requested','rejected','withdrawn','active','closed','expired','revoked')),
	CONSTRAINT "case_grant_outcome_code" CHECK("case_grant"."outcome_code" IS NULL OR "case_grant"."outcome_code" IN ('no_action','informal_action','formal_process','escalated','legal_hold')),
	CONSTRAINT "case_grant_created_at" CHECK("case_grant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "case_grant_updated_at" CHECK("case_grant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "case_grant_version" CHECK("case_grant"."version" >= 1),
	CONSTRAINT "case_grant_range_from" CHECK(date("case_grant"."range_from") IS "case_grant"."range_from"),
	CONSTRAINT "case_grant_range_to" CHECK(date("case_grant"."range_to") IS "case_grant"."range_to"),
	CONSTRAINT "case_grant_activated_at" CHECK("case_grant"."activated_at" IS NULL OR "case_grant"."activated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "case_grant_expires_at" CHECK("case_grant"."expires_at" IS NULL OR "case_grant"."expires_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "case_grant_subject_notified_at" CHECK("case_grant"."subject_notified_at" IS NULL OR "case_grant"."subject_notified_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "case_grant_not_self" CHECK("case_grant"."requester_person_id" <> "case_grant"."subject_person_id"),
	CONSTRAINT "case_grant_range" CHECK("case_grant"."range_to" >= "case_grant"."range_from"),
	CONSTRAINT "case_grant_closed_outcome" CHECK("case_grant"."state" <> 'closed' OR "case_grant"."outcome_code" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_case_requester` ON `case_grant` (`requester_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_case_subject` ON `case_grant` (`subject_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `delegation` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`delegator_person_id` text NOT NULL,
	`delegate_person_id` text NOT NULL,
	`created_by_role` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text NOT NULL,
	`covers_from` text NOT NULL,
	`state` text NOT NULL,
	`end_reason_code` text,
	`ended_at` text,
	`end_warned_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`delegator_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`delegate_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "delegation_created_by_role" CHECK("delegation"."created_by_role" IN ('manager','hr_admin')),
	CONSTRAINT "delegation_state" CHECK("delegation"."state" IN ('active','ended','expired','auto_ended')),
	CONSTRAINT "delegation_created_at" CHECK("delegation"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "delegation_updated_at" CHECK("delegation"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "delegation_version" CHECK("delegation"."version" >= 1),
	CONSTRAINT "delegation_valid_from" CHECK(date("delegation"."valid_from") IS "delegation"."valid_from"),
	CONSTRAINT "delegation_valid_to" CHECK(date("delegation"."valid_to") IS "delegation"."valid_to"),
	CONSTRAINT "delegation_covers_from" CHECK(date("delegation"."covers_from") IS "delegation"."covers_from"),
	CONSTRAINT "delegation_ended_at" CHECK("delegation"."ended_at" IS NULL OR "delegation"."ended_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "delegation_end_warned_at" CHECK("delegation"."end_warned_at" IS NULL OR "delegation"."end_warned_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "delegation_delegate" CHECK("delegation"."delegate_person_id" NOT IN ("delegation"."subject_person_id", "delegation"."delegator_person_id")),
	CONSTRAINT "delegation_length" CHECK(julianday("delegation"."valid_to") - julianday("delegation"."valid_from") BETWEEN 1 AND 183)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_delegation_active` ON `delegation` (`subject_person_id`) WHERE "delegation"."state" = 'active';--> statement-breakpoint
CREATE INDEX `ix_delegation_delegate` ON `delegation` (`delegate_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_delegation_delegator` ON `delegation` (`delegator_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `handoff_grant` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`old_manager_person_id` text NOT NULL,
	`new_manager_person_id` text NOT NULL,
	`effective_on` text NOT NULL,
	`expires_on` text NOT NULL,
	`handoff_record_id` text,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`old_manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`new_manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`handoff_record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "handoff_grant_state" CHECK("handoff_grant"."state" IN ('active','submitted','expired','revoked')),
	CONSTRAINT "handoff_grant_created_at" CHECK("handoff_grant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "handoff_grant_updated_at" CHECK("handoff_grant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "handoff_grant_version" CHECK("handoff_grant"."version" >= 1),
	CONSTRAINT "handoff_grant_effective_on" CHECK(date("handoff_grant"."effective_on") IS "handoff_grant"."effective_on"),
	CONSTRAINT "handoff_grant_expires_on" CHECK(date("handoff_grant"."expires_on") IS "handoff_grant"."expires_on"),
	CONSTRAINT "handoff_grant_managers" CHECK("handoff_grant"."old_manager_person_id" <> "handoff_grant"."new_manager_person_id")
);
--> statement-breakpoint
CREATE INDEX `ix_handoff_old` ON `handoff_grant` (`old_manager_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_handoff_state` ON `handoff_grant` (`state`,`expires_on`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_handoff_grant_subject_effective` ON `handoff_grant` (`subject_person_id`,`effective_on`);--> statement-breakpoint
CREATE TABLE `person_pref` (
	`person_id` text PRIMARY KEY NOT NULL,
	`first_run_seen_at` text,
	`guide_seen_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "person_pref_guide_seen_json" CHECK(json_valid("person_pref"."guide_seen_json")),
	CONSTRAINT "person_pref_created_at" CHECK("person_pref"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "person_pref_updated_at" CHECK("person_pref"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "person_pref_version" CHECK("person_pref"."version" >= 1),
	CONSTRAINT "person_pref_first_run_seen_at" CHECK("person_pref"."first_run_seen_at" IS NULL OR "person_pref"."first_run_seen_at" LIKE '____-__-__T__:__:__.___Z')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `reviewer_override` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`reviewer_person_id` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`reason_code` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "reviewer_override_created_at" CHECK("reviewer_override"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "reviewer_override_updated_at" CHECK("reviewer_override"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "reviewer_override_version" CHECK("reviewer_override"."version" >= 1),
	CONSTRAINT "reviewer_override_valid_from" CHECK(date("reviewer_override"."valid_from") IS "reviewer_override"."valid_from"),
	CONSTRAINT "reviewer_override_valid_to" CHECK("reviewer_override"."valid_to" IS NULL OR date("reviewer_override"."valid_to") IS "reviewer_override"."valid_to"),
	CONSTRAINT "reviewer_override_not_self" CHECK("reviewer_override"."subject_person_id" <> "reviewer_override"."reviewer_person_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_reviewer_override_open` ON `reviewer_override` (`programme_id`,`subject_person_id`) WHERE "reviewer_override"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_reviewer_override_reviewer` ON `reviewer_override` (`reviewer_person_id`,`valid_to`);--> statement-breakpoint
CREATE TABLE `role_grant` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`role` text NOT NULL,
	`scope_kind` text NOT NULL,
	`scope_json` text DEFAULT '[]' NOT NULL,
	`state` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`requested_by_person_id` text NOT NULL,
	`approval_id` text,
	`suspended_reason_code` text,
	`bootstrap` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "role_grant_role" CHECK("role_grant"."role" IN ('hr_admin','hrbp','programme_owner','leadership_viewer','system_admin','hr_sponsor','tech_lead')),
	CONSTRAINT "role_grant_scope_kind" CHECK("role_grant"."scope_kind" IN ('global','departments','programme')),
	CONSTRAINT "role_grant_scope_json" CHECK(json_valid("role_grant"."scope_json")),
	CONSTRAINT "role_grant_state" CHECK("role_grant"."state" IN ('requested','active','suspended','revoked','expired','rejected')),
	CONSTRAINT "role_grant_bootstrap" CHECK("role_grant"."bootstrap" IN (0,1)),
	CONSTRAINT "role_grant_created_at" CHECK("role_grant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "role_grant_updated_at" CHECK("role_grant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "role_grant_version" CHECK("role_grant"."version" >= 1),
	CONSTRAINT "role_grant_valid_from" CHECK(date("role_grant"."valid_from") IS "role_grant"."valid_from"),
	CONSTRAINT "role_grant_valid_to" CHECK("role_grant"."valid_to" IS NULL OR date("role_grant"."valid_to") IS "role_grant"."valid_to"),
	CONSTRAINT "role_grant_programme_owner" CHECK("role_grant"."role" <> 'programme_owner' OR "role_grant"."scope_kind" = 'programme'),
	CONSTRAINT "role_grant_hrbp" CHECK("role_grant"."role" <> 'hrbp' OR "role_grant"."scope_kind" = 'departments'),
	CONSTRAINT "role_grant_bootstrap_role" CHECK("role_grant"."bootstrap" = 0 OR "role_grant"."role" IN ('system_admin','hr_admin')),
	CONSTRAINT "role_grant_active" CHECK("role_grant"."state" <> 'active' OR "role_grant"."approval_id" IS NOT NULL OR "role_grant"."bootstrap" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_role_grant_bootstrap` ON `role_grant` (`role`) WHERE "role_grant"."bootstrap" = 1;--> statement-breakpoint
CREATE INDEX `ix_role_grant_person` ON `role_grant` (`person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_role_grant_role` ON `role_grant` (`role`,`state`);--> statement-breakpoint
CREATE TABLE `session` (
	`id_hash` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_activity_at` text NOT NULL,
	`absolute_expires_at` text NOT NULL,
	`idle_limit_s` integer NOT NULL,
	`privileged` integer NOT NULL,
	`step_up_at` text,
	`auth_time_at` text,
	`ip_prefix` text NOT NULL,
	`ua_hash` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_privileged" CHECK("session"."privileged" IN (0,1)),
	CONSTRAINT "session_idle_limit_s" CHECK("session"."idle_limit_s" IN (900,1800)),
	CONSTRAINT "session_step_up_at" CHECK("session"."step_up_at" IS NULL OR "session"."step_up_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "session_auth_time_at" CHECK("session"."auth_time_at" IS NULL OR "session"."auth_time_at" LIKE '____-__-__T__:__:__.___Z')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_session_person` ON `session` (`person_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `split_rating_grant` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`grantee_person_id` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`state` text NOT NULL,
	`expires_on` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`grantee_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "split_rating_grant_state" CHECK("split_rating_grant"."state" IN ('active','expired','revoked')),
	CONSTRAINT "split_rating_grant_created_at" CHECK("split_rating_grant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "split_rating_grant_updated_at" CHECK("split_rating_grant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "split_rating_grant_version" CHECK("split_rating_grant"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX `ix_split_grant_grantee` ON `split_rating_grant` (`grantee_person_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_split_rating_grant_cycle_subject_grantee` ON `split_rating_grant` (`cycle_id`,`subject_person_id`,`grantee_person_id`);--> statement-breakpoint
CREATE TABLE `audit_digest` (
	`day_ist` text PRIMARY KEY NOT NULL,
	`first_seq` integer NOT NULL,
	`last_seq` integer NOT NULL,
	`event_count` integer NOT NULL,
	`prev_chain_sha256` text NOT NULL,
	`chain_sha256` text NOT NULL,
	`computed_at` text NOT NULL,
	`recomputed_at` text,
	`recompute_ok` integer,
	CONSTRAINT "audit_digest_recompute_ok" CHECK("audit_digest"."recompute_ok" IS NULL OR "audit_digest"."recompute_ok" IN (0,1)),
	CONSTRAINT "audit_digest_day_ist" CHECK(date("audit_digest"."day_ist") IS "audit_digest"."day_ist"),
	CONSTRAINT "audit_digest_recomputed_at" CHECK("audit_digest"."recomputed_at" IS NULL OR "audit_digest"."recomputed_at" LIKE '____-__-__T__:__:__.___Z')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `audit_event` (
	`seq` integer PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`occurred_at` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_person_ref` text,
	`on_behalf_of_ref` text,
	`session_id_hash` text,
	`request_id` text,
	`ip_prefix` text,
	`ua_hash` text,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_ids_json` text DEFAULT '[]' NOT NULL,
	`subject_person_ref` text,
	`programme_id` text,
	`cycle_id` text,
	`basis` text,
	`grant_id` text,
	`decision` text NOT NULL,
	`reason_code` text,
	`details_json` text DEFAULT '{}' NOT NULL,
	`dedupe_key` text,
	CONSTRAINT "audit_event_actor_type" CHECK("audit_event"."actor_type" IN ('person','system','break_glass')),
	CONSTRAINT "audit_event_resource_ids_json" CHECK(json_valid("audit_event"."resource_ids_json")),
	CONSTRAINT "audit_event_decision" CHECK("audit_event"."decision" IN ('allow','deny','not_found')),
	CONSTRAINT "audit_event_details_json" CHECK(json_valid("audit_event"."details_json"))
);
--> statement-breakpoint
CREATE INDEX `ix_audit_actor` ON `audit_event` (`actor_person_ref`,`seq`);--> statement-breakpoint
CREATE INDEX `ix_audit_subject` ON `audit_event` (`subject_person_ref`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_audit_dedupe` ON `audit_event` (`dedupe_key`) WHERE "audit_event"."dedupe_key" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `person_ref` (
	`ref` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`anonymised_at` text,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "person_ref_anonymised_at" CHECK("person_ref"."anonymised_at" IS NULL OR "person_ref"."anonymised_at" LIKE '____-__-__T__:__:__.___Z')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_person_ref_person_id` ON `person_ref` (`person_id`);--> statement-breakpoint
CREATE TABLE `feedback_aggregate` (
	`request_id` text NOT NULL,
	`question_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`n` integer NOT NULL,
	`items_json` text NOT NULL,
	`created_on` text NOT NULL,
	`delete_after_on` text NOT NULL,
	PRIMARY KEY(`request_id`, `question_id`),
	FOREIGN KEY (`request_id`) REFERENCES `feedback_request`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feedback_aggregate_items_json" CHECK(json_valid("feedback_aggregate"."items_json")),
	CONSTRAINT "feedback_aggregate_n" CHECK("feedback_aggregate"."n" >= 0),
	CONSTRAINT "feedback_aggregate_created_on" CHECK(date("feedback_aggregate"."created_on") IS "feedback_aggregate"."created_on"),
	CONSTRAINT "feedback_aggregate_delete_after_on" CHECK(date("feedback_aggregate"."delete_after_on") IS "feedback_aggregate"."delete_after_on")
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_feedback_aggregate_subject` ON `feedback_aggregate` (`subject_person_id`);--> statement-breakpoint
CREATE TABLE `feedback_nomination` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`rater_person_id` text NOT NULL,
	`added_by` text NOT NULL,
	`state` text NOT NULL,
	`responded` integer DEFAULT false NOT NULL,
	`replaced_by_id` text,
	`decline_reason_ct` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `feedback_request`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rater_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`replaced_by_id`) REFERENCES `feedback_nomination`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feedback_nomination_added_by" CHECK("feedback_nomination"."added_by" IN ('self','reviewer')),
	CONSTRAINT "feedback_nomination_state" CHECK("feedback_nomination"."state" IN ('proposed','approved','declined','replaced','removed')),
	CONSTRAINT "feedback_nomination_responded" CHECK("feedback_nomination"."responded" IN (0,1)),
	CONSTRAINT "feedback_nomination_decline_reason_ct" CHECK("feedback_nomination"."decline_reason_ct" IS NULL OR "feedback_nomination"."decline_reason_ct" LIKE 'v1.%'),
	CONSTRAINT "feedback_nomination_created_at" CHECK("feedback_nomination"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feedback_nomination_updated_at" CHECK("feedback_nomination"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feedback_nomination_version" CHECK("feedback_nomination"."version" >= 1),
	CONSTRAINT "feedback_nomination_not_self" CHECK("feedback_nomination"."rater_person_id" <> "feedback_nomination"."subject_person_id")
);
--> statement-breakpoint
CREATE INDEX `ix_feedback_nomination_rater` ON `feedback_nomination` (`rater_person_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_feedback_nomination_request_rater` ON `feedback_nomination` (`request_id`,`rater_person_id`);--> statement-breakpoint
CREATE TABLE `feedback_request` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`component_key` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`reviewer_person_id` text NOT NULL,
	`mode` text NOT NULL,
	`k` integer NOT NULL,
	`min_nominations` integer NOT NULL,
	`max_nominations` integer NOT NULL,
	`state` text NOT NULL,
	`n_submitted` integer,
	`closed_at` text,
	`delete_after_on` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feedback_request_mode" CHECK("feedback_request"."mode" IN ('anonymous','reviewer_visible')),
	CONSTRAINT "feedback_request_state" CHECK("feedback_request"."state" IN ('nominating','awaiting_approval','open','closed_aggregated','closed_sealed','visible_until_release','sealed','deleted')),
	CONSTRAINT "feedback_request_created_at" CHECK("feedback_request"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feedback_request_updated_at" CHECK("feedback_request"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feedback_request_version" CHECK("feedback_request"."version" >= 1),
	CONSTRAINT "feedback_request_k" CHECK("feedback_request"."k" >= 3),
	CONSTRAINT "feedback_request_min_nominations" CHECK("feedback_request"."min_nominations" >= 2),
	CONSTRAINT "feedback_request_closed_at" CHECK("feedback_request"."closed_at" IS NULL OR "feedback_request"."closed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feedback_request_delete_after_on" CHECK("feedback_request"."delete_after_on" IS NULL OR date("feedback_request"."delete_after_on") IS "feedback_request"."delete_after_on"),
	CONSTRAINT "feedback_request_anonymous_k" CHECK("feedback_request"."mode" = 'reviewer_visible' OR "feedback_request"."min_nominations" >= "feedback_request"."k"),
	CONSTRAINT "feedback_request_nominations" CHECK("feedback_request"."max_nominations" >= "feedback_request"."min_nominations")
);
--> statement-breakpoint
CREATE INDEX `ix_feedback_request_reviewer` ON `feedback_request` (`reviewer_person_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_feedback_request_cycle_component_subject` ON `feedback_request` (`cycle_id`,`component_key`,`subject_person_id`);--> statement-breakpoint
CREATE TABLE `feedback_response` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`handle` text,
	`rater_person_id` text,
	`answers_json` text NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `feedback_request`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rater_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feedback_response_answers_json" CHECK(json_valid("feedback_response"."answers_json")),
	CONSTRAINT "feedback_response_handle_or_rater" CHECK("feedback_response"."handle" IS NULL OR "feedback_response"."rater_person_id" IS NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_feedback_response_handle` ON `feedback_response` (`request_id`,`handle`) WHERE "feedback_response"."handle" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_feedback_response_named` ON `feedback_response` (`request_id`,`rater_person_id`) WHERE "feedback_response"."rater_person_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `cycle` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`programme_version_id` text NOT NULL,
	`company_settings_version_id` text NOT NULL,
	`family_key` text NOT NULL,
	`kind` text NOT NULL,
	`period_key` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`reference_on` text NOT NULL,
	`state` text NOT NULL,
	`roster_frozen_at` text,
	`release_on` text,
	`release_opened_at` text,
	`transition` integer DEFAULT false NOT NULL,
	`needs_extension` integer DEFAULT false NOT NULL,
	`opened_at` text,
	`closed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_settings_version_id`) REFERENCES `company_settings_version`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cycle_kind" CHECK("cycle"."kind" IN ('checkin','review','rating','weekly','talent','goals')),
	CONSTRAINT "cycle_state" CHECK("cycle"."state" IN ('scheduled','open','closing','finalising','closed','cancelled')),
	CONSTRAINT "cycle_transition" CHECK("cycle"."transition" IN (0,1)),
	CONSTRAINT "cycle_needs_extension" CHECK("cycle"."needs_extension" IN (0,1)),
	CONSTRAINT "cycle_created_at" CHECK("cycle"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_updated_at" CHECK("cycle"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_version" CHECK("cycle"."version" >= 1),
	CONSTRAINT "cycle_period_from" CHECK(date("cycle"."period_from") IS "cycle"."period_from"),
	CONSTRAINT "cycle_period_to" CHECK(date("cycle"."period_to") IS "cycle"."period_to"),
	CONSTRAINT "cycle_reference_on" CHECK(date("cycle"."reference_on") IS "cycle"."reference_on"),
	CONSTRAINT "cycle_roster_frozen_at" CHECK("cycle"."roster_frozen_at" IS NULL OR "cycle"."roster_frozen_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_release_on" CHECK("cycle"."release_on" IS NULL OR date("cycle"."release_on") IS "cycle"."release_on"),
	CONSTRAINT "cycle_release_opened_at" CHECK("cycle"."release_opened_at" IS NULL OR "cycle"."release_opened_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_opened_at" CHECK("cycle"."opened_at" IS NULL OR "cycle"."opened_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_closed_at" CHECK("cycle"."closed_at" IS NULL OR "cycle"."closed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_period_order" CHECK("cycle"."period_to" >= "cycle"."period_from"),
	CONSTRAINT "cycle_release" CHECK("cycle"."kind" IN ('rating','review') OR "cycle"."release_on" IS NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_cycle_state` ON `cycle` (`state`,`programme_id`);--> statement-breakpoint
CREATE INDEX `ix_cycle_period` ON `cycle` (`programme_id`,`kind`,`period_from`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_cycle_programme_family_period` ON `cycle` (`programme_id`,`family_key`,`period_key`);--> statement-breakpoint
CREATE TABLE `cycle_parameter` (
	`cycle_id` text NOT NULL,
	`key` text NOT NULL,
	`seq` integer NOT NULL,
	`value_milli` integer NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`reason_code` text,
	`set_by_person_id` text NOT NULL,
	`set_at` text NOT NULL,
	PRIMARY KEY(`cycle_id`, `key`, `seq`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cycle_parameter_key" CHECK("cycle_parameter"."key" IN ('winner_roas_cutoff','winner_min_spend','eligibility_min_spend')),
	CONSTRAINT "cycle_parameter_locked" CHECK("cycle_parameter"."locked" IN (0,1)),
	CONSTRAINT "cycle_parameter_seq" CHECK("cycle_parameter"."seq" >= 1),
	CONSTRAINT "cycle_parameter_value_milli" CHECK("cycle_parameter"."value_milli" >= 0),
	CONSTRAINT "cycle_parameter_reason" CHECK("cycle_parameter"."seq" = 1 OR "cycle_parameter"."reason_code" IS NOT NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `cycle_participant` (
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`department_id` text,
	`pod_id` text,
	`primary_manager_id` text,
	`accountable_person_id` text,
	`department_head_id` text,
	`designation_key` text,
	`employment_type` text NOT NULL,
	`joined_on` text,
	`tenure_days` integer,
	`profile_key` text,
	`eligibility` text NOT NULL,
	`dept_head_step` text DEFAULT 'off' NOT NULL,
	`added_after_freeze` integer DEFAULT false NOT NULL,
	`frozen_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`cycle_id`, `subject_person_id`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pod_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`primary_manager_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`accountable_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`department_head_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cycle_participant_eligibility" CHECK("cycle_participant"."eligibility" IN ('eligible','conversation_only','ineligible_tenure','ineligible_type','on_notice','excluded')),
	CONSTRAINT "cycle_participant_dept_head_step" CHECK("cycle_participant"."dept_head_step" IN ('off','required','not_required_is_reviewer','not_required_vacant','not_required_is_subject')),
	CONSTRAINT "cycle_participant_added_after_freeze" CHECK("cycle_participant"."added_after_freeze" IN (0,1)),
	CONSTRAINT "cycle_participant_created_at" CHECK("cycle_participant"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_participant_updated_at" CHECK("cycle_participant"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_participant_version" CHECK("cycle_participant"."version" >= 1),
	CONSTRAINT "cycle_participant_joined_on" CHECK("cycle_participant"."joined_on" IS NULL OR date("cycle_participant"."joined_on") IS "cycle_participant"."joined_on")
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_cp_subject` ON `cycle_participant` (`subject_person_id`,`cycle_id`);--> statement-breakpoint
CREATE INDEX `ix_cp_accountable` ON `cycle_participant` (`accountable_person_id`,`cycle_id`);--> statement-breakpoint
CREATE INDEX `ix_cp_department` ON `cycle_participant` (`cycle_id`,`department_id`);--> statement-breakpoint
CREATE TABLE `cycle_window` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`window_key` text NOT NULL,
	`open_at` text NOT NULL,
	`due_at` text NOT NULL,
	`grace_until` text,
	`close_at` text NOT NULL,
	`state` text NOT NULL,
	`extended_count` integer DEFAULT 0 NOT NULL,
	`last_reason_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cycle_window_window_key" CHECK("cycle_window"."window_key" IN ('main','self_review','manager_review','one_on_one','actuals_import','work_ethics','rating','department_head','feedback_nomination','feedback','assessment','acknowledge','goal_setting','goal_review')),
	CONSTRAINT "cycle_window_state" CHECK("cycle_window"."state" IN ('scheduled','open','closed')),
	CONSTRAINT "cycle_window_created_at" CHECK("cycle_window"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_window_updated_at" CHECK("cycle_window"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_window_version" CHECK("cycle_window"."version" >= 1),
	CONSTRAINT "cycle_window_grace_until" CHECK("cycle_window"."grace_until" IS NULL OR "cycle_window"."grace_until" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "cycle_window_order" CHECK("cycle_window"."open_at" <= "cycle_window"."due_at" AND "cycle_window"."due_at" <= COALESCE("cycle_window"."grace_until", "cycle_window"."due_at")
        AND COALESCE("cycle_window"."grace_until", "cycle_window"."due_at") <= "cycle_window"."close_at")
);
--> statement-breakpoint
CREATE INDEX `ix_window_open` ON `cycle_window` (`state`,`open_at`);--> statement-breakpoint
CREATE INDEX `ix_window_close` ON `cycle_window` (`state`,`close_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_cycle_window_cycle_window_key` ON `cycle_window` (`cycle_id`,`window_key`);--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`kind` text NOT NULL,
	`url_ct` text,
	`upload_id` text,
	`label_ct` text,
	`added_by_person_id` text NOT NULL,
	`state` text NOT NULL,
	`removed_by_person_id` text,
	`removed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`upload_id`) REFERENCES `upload`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`removed_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "evidence_kind" CHECK("evidence"."kind" IN ('link','file')),
	CONSTRAINT "evidence_url_ct" CHECK("evidence"."url_ct" IS NULL OR "evidence"."url_ct" LIKE 'v1.%'),
	CONSTRAINT "evidence_label_ct" CHECK("evidence"."label_ct" IS NULL OR "evidence"."label_ct" LIKE 'v1.%'),
	CONSTRAINT "evidence_state" CHECK("evidence"."state" IN ('active','removed')),
	CONSTRAINT "evidence_created_at" CHECK("evidence"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "evidence_updated_at" CHECK("evidence"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "evidence_version" CHECK("evidence"."version" >= 1),
	CONSTRAINT "evidence_removed_at" CHECK("evidence"."removed_at" IS NULL OR "evidence"."removed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "evidence_link" CHECK(("evidence"."kind" = 'link') = ("evidence"."url_ct" IS NOT NULL)),
	CONSTRAINT "evidence_file" CHECK(("evidence"."kind" = 'file') = ("evidence"."upload_id" IS NOT NULL)),
	CONSTRAINT "evidence_removed" CHECK("evidence"."state" <> 'removed' OR "evidence"."removed_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_evidence_upload_id` ON `evidence` (`upload_id`);--> statement-breakpoint
CREATE INDEX `ix_evidence_goal` ON `evidence` (`goal_id`,`state`);--> statement-breakpoint
CREATE TABLE `upload` (
	`id` text PRIMARY KEY NOT NULL,
	`object_key` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`parent_type` text NOT NULL,
	`parent_id` text NOT NULL,
	`content_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`file_name_ct` text NOT NULL,
	`encrypted` integer NOT NULL,
	`key_id` text,
	`state` text NOT NULL,
	`uploaded_by_person_id` text NOT NULL,
	`stored_at` text,
	`attached_at` text,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`key_id`) REFERENCES `data_key`(`key_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "upload_parent_type" CHECK("upload"."parent_type" IN ('goal','record','outcome')),
	CONSTRAINT "upload_file_name_ct" CHECK("upload"."file_name_ct" LIKE 'v1.%'),
	CONSTRAINT "upload_encrypted" CHECK("upload"."encrypted" IN (0,1)),
	CONSTRAINT "upload_state" CHECK("upload"."state" IN ('pending','stored','attached','deleted')),
	CONSTRAINT "upload_created_at" CHECK("upload"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "upload_updated_at" CHECK("upload"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "upload_version" CHECK("upload"."version" >= 1),
	CONSTRAINT "upload_size_bytes" CHECK("upload"."size_bytes" >= 1),
	CONSTRAINT "upload_sha256" CHECK(length("upload"."sha256") = 64),
	CONSTRAINT "upload_stored_at" CHECK("upload"."stored_at" IS NULL OR "upload"."stored_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "upload_attached_at" CHECK("upload"."attached_at" IS NULL OR "upload"."attached_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "upload_deleted_at" CHECK("upload"."deleted_at" IS NULL OR "upload"."deleted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "upload_encrypted_key" CHECK("upload"."encrypted" = 0 OR "upload"."key_id" IS NOT NULL),
	CONSTRAINT "upload_attached" CHECK("upload"."state" <> 'attached' OR "upload"."attached_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_upload_object_key` ON `upload` (`object_key`);--> statement-breakpoint
CREATE INDEX `ix_upload_parent` ON `upload` (`parent_type`,`parent_id`);--> statement-breakpoint
CREATE INDEX `ix_upload_state` ON `upload` (`state`,`created_at`);--> statement-breakpoint
CREATE TABLE `export_batch` (
	`id` text PRIMARY KEY NOT NULL,
	`series` text NOT NULL,
	`seq` integer NOT NULL,
	`programme_id` text,
	`exporter_person_id` text NOT NULL,
	`purpose_code` text NOT NULL,
	`params_json` text NOT NULL,
	`row_count` integer NOT NULL,
	`csv_sha256` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`exporter_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "export_batch_series" CHECK("export_batch"."series" IN ('weekly','company_rating')),
	CONSTRAINT "export_batch_params_json" CHECK(json_valid("export_batch"."params_json")),
	CONSTRAINT "export_batch_state" CHECK("export_batch"."state" IN ('building','published')),
	CONSTRAINT "export_batch_seq" CHECK("export_batch"."seq" >= 1)
);
--> statement-breakpoint
CREATE INDEX `ix_export_exporter` ON `export_batch` (`exporter_person_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_export_batch_series_seq` ON `export_batch` (`series`,`seq`);--> statement-breakpoint
CREATE TABLE `export_row` (
	`export_batch_id` text NOT NULL,
	`row_no` integer NOT NULL,
	`subject_person_id` text NOT NULL,
	`source_json` text NOT NULL,
	`values_json` text NOT NULL,
	`row_sha256` text NOT NULL,
	`amended_since_last` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`export_batch_id`, `row_no`),
	FOREIGN KEY (`export_batch_id`) REFERENCES `export_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "export_row_source_json" CHECK(json_valid("export_row"."source_json")),
	CONSTRAINT "export_row_values_json" CHECK(json_valid("export_row"."values_json")),
	CONSTRAINT "export_row_amended_since_last" CHECK("export_row"."amended_since_last" IN (0,1)),
	CONSTRAINT "export_row_row_no" CHECK("export_row"."row_no" >= 1)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_export_row_subject` ON `export_row` (`subject_person_id`,`export_batch_id`);--> statement-breakpoint
CREATE TABLE `goal` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`programme_version_id` text NOT NULL,
	`cycle_id` text,
	`subject_person_id` text NOT NULL,
	`accountable_person_id` text NOT NULL,
	`period_key` text NOT NULL,
	`ordinal` integer NOT NULL,
	`key_result_id` text,
	`state` text NOT NULL,
	`current_seq` integer DEFAULT 0 NOT NULL,
	`draft_ct` text,
	`draft_author_person_id` text,
	`delivery_point` integer,
	`judgement_ct` text,
	`judged_by_person_id` text,
	`judged_at` text,
	`drop_reason_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`accountable_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`key_result_id`) REFERENCES `key_result`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`draft_author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`judged_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "goal_state" CHECK("goal"."state" IN ('draft','proposed','agreed','judged','dropped')),
	CONSTRAINT "goal_draft_ct" CHECK("goal"."draft_ct" IS NULL OR "goal"."draft_ct" LIKE 'v1.%'),
	CONSTRAINT "goal_judgement_ct" CHECK("goal"."judgement_ct" IS NULL OR "goal"."judgement_ct" LIKE 'v1.%'),
	CONSTRAINT "goal_created_at" CHECK("goal"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "goal_updated_at" CHECK("goal"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "goal_version" CHECK("goal"."version" >= 1),
	CONSTRAINT "goal_ordinal" CHECK("goal"."ordinal" >= 1),
	CONSTRAINT "goal_current_seq" CHECK("goal"."current_seq" >= 0),
	CONSTRAINT "goal_delivery_point" CHECK("goal"."delivery_point" IS NULL OR "goal"."delivery_point" BETWEEN 1 AND 9),
	CONSTRAINT "goal_judged_at" CHECK("goal"."judged_at" IS NULL OR "goal"."judged_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "goal_not_self" CHECK("goal"."accountable_person_id" <> "goal"."subject_person_id"),
	CONSTRAINT "goal_agreed_seq" CHECK("goal"."state" IN ('draft','proposed') OR "goal"."current_seq" >= 1 OR "goal"."state" = 'dropped'),
	CONSTRAINT "goal_judged" CHECK("goal"."state" <> 'judged' OR ("goal"."delivery_point" IS NOT NULL AND "goal"."judged_by_person_id" IS NOT NULL)),
	CONSTRAINT "goal_judge_not_subject" CHECK("goal"."judged_by_person_id" IS NULL OR "goal"."judged_by_person_id" <> "goal"."subject_person_id"),
	CONSTRAINT "goal_dropped_reason" CHECK("goal"."state" <> 'dropped' OR "goal"."drop_reason_code" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_goal_subject` ON `goal` (`subject_person_id`,`period_key`);--> statement-breakpoint
CREATE INDEX `ix_goal_accountable` ON `goal` (`accountable_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_goal_key_result` ON `goal` (`key_result_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_goal_programme_subject_period_ordinal` ON `goal` (`programme_id`,`subject_person_id`,`period_key`,`ordinal`);--> statement-breakpoint
CREATE TABLE `goal_version` (
	`goal_id` text NOT NULL,
	`seq` integer NOT NULL,
	`subject_person_id` text NOT NULL,
	`content_ct` text NOT NULL,
	`key_result_id` text,
	`agreed_by_person_id` text NOT NULL,
	`agreed_at` text NOT NULL,
	`change_reason_code` text,
	PRIMARY KEY(`goal_id`, `seq`),
	FOREIGN KEY (`goal_id`) REFERENCES `goal`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`key_result_id`) REFERENCES `key_result`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agreed_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "goal_version_content_ct" CHECK("goal_version"."content_ct" LIKE 'v1.%'),
	CONSTRAINT "goal_version_seq" CHECK("goal_version"."seq" >= 1),
	CONSTRAINT "goal_version_change_reason" CHECK("goal_version"."seq" = 1 OR "goal_version"."change_reason_code" IS NOT NULL),
	CONSTRAINT "goal_version_not_self" CHECK("goal_version"."agreed_by_person_id" <> "goal_version"."subject_person_id")
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_goal_version_subject` ON `goal_version` (`subject_person_id`,`agreed_at`);--> statement-breakpoint
CREATE TABLE `key_result` (
	`id` text PRIMARY KEY NOT NULL,
	`objective_id` text NOT NULL,
	`org_unit_id` text NOT NULL,
	`period_key` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`ordinal` integer NOT NULL,
	`title` text NOT NULL,
	`state` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`objective_id`) REFERENCES `objective`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "key_result_state" CHECK("key_result"."state" IN ('draft','published','retired')),
	CONSTRAINT "key_result_created_at" CHECK("key_result"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "key_result_updated_at" CHECK("key_result"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "key_result_version" CHECK("key_result"."version" >= 1),
	CONSTRAINT "key_result_period_from" CHECK(date("key_result"."period_from") IS "key_result"."period_from"),
	CONSTRAINT "key_result_period_to" CHECK(date("key_result"."period_to") IS "key_result"."period_to"),
	CONSTRAINT "key_result_ordinal" CHECK("key_result"."ordinal" >= 1),
	CONSTRAINT "key_result_title" CHECK(length("key_result"."title") BETWEEN 1 AND 200),
	CONSTRAINT "key_result_published_at" CHECK("key_result"."published_at" IS NULL OR "key_result"."published_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "key_result_period_order" CHECK("key_result"."period_to" > "key_result"."period_from")
);
--> statement-breakpoint
CREATE INDEX `ix_key_result_objective` ON `key_result` (`objective_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_key_result_period` ON `key_result` (`period_key`,`org_unit_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_key_result_unit_period_ordinal` ON `key_result` (`org_unit_id`,`period_key`,`ordinal`);--> statement-breakpoint
CREATE TABLE `kpi_link` (
	`subject_person_id` text NOT NULL,
	`programme_id` text NOT NULL,
	`period_key` text NOT NULL,
	`metric_key` text NOT NULL,
	`key_result_id` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`subject_person_id`, `period_key`, `metric_key`),
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`key_result_id`) REFERENCES `key_result`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "kpi_link_created_at" CHECK("kpi_link"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "kpi_link_updated_at" CHECK("kpi_link"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "kpi_link_version" CHECK("kpi_link"."version" >= 1)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_kpi_link_key_result` ON `kpi_link` (`key_result_id`);--> statement-breakpoint
CREATE TABLE `objective` (
	`id` text PRIMARY KEY NOT NULL,
	`period_key` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`company_settings_version_id` text NOT NULL,
	`ordinal` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`state` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`company_settings_version_id`) REFERENCES `company_settings_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "objective_state" CHECK("objective"."state" IN ('draft','published','retired')),
	CONSTRAINT "objective_created_at" CHECK("objective"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "objective_updated_at" CHECK("objective"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "objective_version" CHECK("objective"."version" >= 1),
	CONSTRAINT "objective_period_from" CHECK(date("objective"."period_from") IS "objective"."period_from"),
	CONSTRAINT "objective_period_to" CHECK(date("objective"."period_to") IS "objective"."period_to"),
	CONSTRAINT "objective_ordinal" CHECK("objective"."ordinal" >= 1),
	CONSTRAINT "objective_title" CHECK(length("objective"."title") BETWEEN 1 AND 120),
	CONSTRAINT "objective_description" CHECK("objective"."description" IS NULL OR length("objective"."description") <= 600),
	CONSTRAINT "objective_published_at" CHECK("objective"."published_at" IS NULL OR "objective"."published_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "objective_period_order" CHECK("objective"."period_to" > "objective"."period_from")
);
--> statement-breakpoint
CREATE INDEX `ix_objective_period` ON `objective` (`period_key`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_objective_period_ordinal` ON `objective` (`period_key`,`ordinal`);--> statement-breakpoint
CREATE TABLE `guardrail_result` (
	`outcome_id` text NOT NULL,
	`outcome_seq` integer NOT NULL,
	`rule` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`mode` text NOT NULL,
	`result` text NOT NULL,
	`route` text NOT NULL,
	`route_ref` text,
	`evidence_json` text NOT NULL,
	`evaluated_at` text NOT NULL,
	PRIMARY KEY(`outcome_id`, `outcome_seq`, `rule`),
	FOREIGN KEY (`outcome_id`) REFERENCES `outcome`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "guardrail_result_rule" CHECK("guardrail_result"."rule" IN ('BR-50','BR-51')),
	CONSTRAINT "guardrail_result_mode" CHECK("guardrail_result"."mode" IN ('warn','block')),
	CONSTRAINT "guardrail_result_result" CHECK("guardrail_result"."result" IN ('pass','warned','justified')),
	CONSTRAINT "guardrail_result_route" CHECK("guardrail_result"."route" IN ('no_rule','concern_evidence','justification','reason')),
	CONSTRAINT "guardrail_result_evidence_json" CHECK(json_valid("guardrail_result"."evidence_json")),
	CONSTRAINT "guardrail_result_outcome_seq" CHECK("guardrail_result"."outcome_seq" >= 1),
	CONSTRAINT "guardrail_result_block_not_warned" CHECK("guardrail_result"."mode" = 'warn' OR "guardrail_result"."result" <> 'warned')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_guardrail_subject` ON `guardrail_result` (`subject_person_id`,`evaluated_at`);--> statement-breakpoint
CREATE TABLE `import_batch` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`scope_key` text NOT NULL,
	`programme_id` text,
	`cycle_id` text,
	`week_on` text,
	`uploader_person_id` text NOT NULL,
	`file_sha256` text NOT NULL,
	`file_name_hash` text NOT NULL,
	`row_count` integer NOT NULL,
	`unit_count` integer NOT NULL,
	`chunks_expected` integer NOT NULL,
	`chunks_received` integer DEFAULT 0 NOT NULL,
	`error_units` integer DEFAULT 0 NOT NULL,
	`is_correction` integer DEFAULT false NOT NULL,
	`correction_reason_code` text,
	`state` text NOT NULL,
	`committed_at` text,
	`source_retain_until` text NOT NULL,
	`active_before` integer,
	`new_count` integer,
	`update_count` integer,
	`exit_count` integer,
	`missing_count` integer,
	`changed_bp` integer,
	`exits_bp` integer,
	`lines_bp` integer,
	`held_reason_code` text,
	`approval_id` text,
	`apply_cursor_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploader_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "import_batch_kind" CHECK("import_batch"."kind" IN ('kpi_actuals','people')),
	CONSTRAINT "import_batch_is_correction" CHECK("import_batch"."is_correction" IN (0,1)),
	CONSTRAINT "import_batch_state" CHECK("import_batch"."state" IN ('created','staging','staged','held','applying','committed','abandoned','expired')),
	CONSTRAINT "import_batch_apply_cursor_json" CHECK(json_valid("import_batch"."apply_cursor_json")),
	CONSTRAINT "import_batch_created_at" CHECK("import_batch"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "import_batch_updated_at" CHECK("import_batch"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "import_batch_version" CHECK("import_batch"."version" >= 1),
	CONSTRAINT "import_batch_week_on" CHECK("import_batch"."week_on" IS NULL OR date("import_batch"."week_on") IS "import_batch"."week_on"),
	CONSTRAINT "import_batch_file_sha256" CHECK(length("import_batch"."file_sha256") = 64),
	CONSTRAINT "import_batch_row_count" CHECK("import_batch"."row_count" BETWEEN 1 AND 20000),
	CONSTRAINT "import_batch_unit_count" CHECK("import_batch"."unit_count" >= 1),
	CONSTRAINT "import_batch_chunks_expected" CHECK("import_batch"."chunks_expected" BETWEEN 1 AND 100),
	CONSTRAINT "import_batch_committed_at" CHECK("import_batch"."committed_at" IS NULL OR "import_batch"."committed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "import_batch_source_retain_until" CHECK(date("import_batch"."source_retain_until") IS "import_batch"."source_retain_until"),
	CONSTRAINT "import_batch_kpi_scope" CHECK("import_batch"."kind" <> 'kpi_actuals' OR ("import_batch"."programme_id" IS NOT NULL AND "import_batch"."cycle_id" IS NOT NULL AND "import_batch"."week_on" IS NOT NULL)),
	CONSTRAINT "import_batch_correction_reason" CHECK("import_batch"."is_correction" = 0 OR "import_batch"."correction_reason_code" IS NOT NULL),
	CONSTRAINT "import_batch_chunks" CHECK("import_batch"."chunks_received" <= "import_batch"."chunks_expected"),
	CONSTRAINT "import_batch_people_states" CHECK("import_batch"."kind" = 'people' OR "import_batch"."state" NOT IN ('held','applying')),
	CONSTRAINT "import_batch_people_active_before" CHECK("import_batch"."kind" <> 'people' OR "import_batch"."state" IN ('created','staging') OR "import_batch"."active_before" IS NOT NULL),
	CONSTRAINT "import_batch_held_reason" CHECK("import_batch"."state" <> 'held' OR "import_batch"."held_reason_code" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_import_duplicate` ON `import_batch` (`kind`,`scope_key`,`file_sha256`) WHERE "import_batch"."state" NOT IN ('abandoned','expired');--> statement-breakpoint
CREATE INDEX `ix_import_uploader` ON `import_batch` (`uploader_person_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `import_row` (
	`import_batch_id` text NOT NULL,
	`unit_key` text NOT NULL,
	`subject_person_id` text,
	`week_on` text,
	`chunk_no` integer NOT NULL,
	`row_numbers_json` text NOT NULL,
	`raw_ct` text NOT NULL,
	`values_json` text,
	`errors_json` text DEFAULT '[]' NOT NULL,
	`state` text NOT NULL,
	`change_kind` text,
	`line_changed` integer DEFAULT false NOT NULL,
	`department_changed` integer DEFAULT false NOT NULL,
	`manager_edit_after` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`import_batch_id`, `unit_key`),
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "import_row_row_numbers_json" CHECK(json_valid("import_row"."row_numbers_json")),
	CONSTRAINT "import_row_raw_ct" CHECK("import_row"."raw_ct" LIKE 'v1.%'),
	CONSTRAINT "import_row_values_json" CHECK("import_row"."values_json" IS NULL OR json_valid("import_row"."values_json")),
	CONSTRAINT "import_row_errors_json" CHECK(json_valid("import_row"."errors_json")),
	CONSTRAINT "import_row_state" CHECK("import_row"."state" IN ('staged','error','committed')),
	CONSTRAINT "import_row_change_kind" CHECK("import_row"."change_kind" IS NULL OR "import_row"."change_kind" IN ('new','update','exit','unchanged')),
	CONSTRAINT "import_row_line_changed" CHECK("import_row"."line_changed" IN (0,1)),
	CONSTRAINT "import_row_department_changed" CHECK("import_row"."department_changed" IN (0,1)),
	CONSTRAINT "import_row_manager_edit_after" CHECK("import_row"."manager_edit_after" IN (0,1)),
	CONSTRAINT "import_row_week_on" CHECK("import_row"."week_on" IS NULL OR date("import_row"."week_on") IS "import_row"."week_on"),
	CONSTRAINT "import_row_chunk_no" CHECK("import_row"."chunk_no" >= 1)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_import_row_chunk` ON `import_row` (`import_batch_id`,`chunk_no`);--> statement-breakpoint
CREATE TABLE `job_run` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`slot` text NOT NULL,
	`state` text NOT NULL,
	`priority` integer DEFAULT 5 NOT NULL,
	`cursor_json` text DEFAULT '{}' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease_until` text,
	`not_before` text NOT NULL,
	`started_at` text,
	`finished_at` text,
	`last_error_code` text,
	`metrics_json` text DEFAULT '{}' NOT NULL,
	CONSTRAINT "job_run_state" CHECK("job_run"."state" IN ('pending','running','done','failed','held','cancelled')),
	CONSTRAINT "job_run_cursor_json" CHECK(json_valid("job_run"."cursor_json")),
	CONSTRAINT "job_run_metrics_json" CHECK(json_valid("job_run"."metrics_json")),
	CONSTRAINT "job_run_priority" CHECK("job_run"."priority" BETWEEN 1 AND 9),
	CONSTRAINT "job_run_started_at" CHECK("job_run"."started_at" IS NULL OR "job_run"."started_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "job_run_finished_at" CHECK("job_run"."finished_at" IS NULL OR "job_run"."finished_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE INDEX `ix_job_run_ready` ON `job_run` (`state`,`priority`,`not_before`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_job_run_job_slot` ON `job_run` (`job`,`slot`);--> statement-breakpoint
CREATE TABLE `job_schedule` (
	`job` text PRIMARY KEY NOT NULL,
	`rule` text NOT NULL,
	`next_due_at` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`bulk` integer DEFAULT false NOT NULL,
	`last_slot` text,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "job_schedule_enabled" CHECK("job_schedule"."enabled" IN (0,1)),
	CONSTRAINT "job_schedule_bulk" CHECK("job_schedule"."bulk" IN (0,1))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `notification` (
	`id` text PRIMARY KEY NOT NULL,
	`natural_key` text NOT NULL,
	`template_key` text NOT NULL,
	`kind` text NOT NULL,
	`recipient_person_id` text NOT NULL,
	`subject_person_id` text,
	`params_json` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_until` text,
	`created_at` text NOT NULL,
	`sent_at` text,
	`last_error_code` text,
	FOREIGN KEY (`recipient_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notification_kind" CHECK("notification"."kind" IN ('event','digest','oversight','security')),
	CONSTRAINT "notification_params_json" CHECK(json_valid("notification"."params_json")),
	CONSTRAINT "notification_status" CHECK("notification"."status" IN ('pending','sent','dead','suppressed','captured'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_notification_key` ON `notification` (`natural_key`);--> statement-breakpoint
CREATE INDEX `ix_notification_due` ON `notification` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `dq_issue` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`severity` text NOT NULL,
	`subject_key` text NOT NULL,
	`person_id` text,
	`org_unit_id` text,
	`details_json` text DEFAULT '{}' NOT NULL,
	`state` text NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`resolved_at` text,
	`resolved_by_person_id` text,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "dq_issue_kind" CHECK("dq_issue"."kind" IN ('manager_unresolved','manager_loop','worker_type_unknown','employment_status_unknown','l2_mismatch','department_missing','department_head_vacant','department_head_ambiguous','email_duplicate','identity_ambiguous','span_over_15','reviewer_invalid','pod_missing','profile_missing','load_held','move_unanswered','backdated_line')),
	CONSTRAINT "dq_issue_severity" CHECK("dq_issue"."severity" IN ('blocking','warning')),
	CONSTRAINT "dq_issue_details_json" CHECK(json_valid("dq_issue"."details_json")),
	CONSTRAINT "dq_issue_state" CHECK("dq_issue"."state" IN ('open','resolved','accepted')),
	CONSTRAINT "dq_issue_created_at" CHECK("dq_issue"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "dq_issue_updated_at" CHECK("dq_issue"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "dq_issue_version" CHECK("dq_issue"."version" >= 1),
	CONSTRAINT "dq_issue_resolved_at" CHECK("dq_issue"."resolved_at" IS NULL OR "dq_issue"."resolved_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_dq_issue_open` ON `dq_issue` (`kind`,`subject_key`) WHERE "dq_issue"."state" = 'open';--> statement-breakpoint
CREATE INDEX `ix_dq_issue_state` ON `dq_issue` (`state`,`severity`,`kind`);--> statement-breakpoint
CREATE TABLE `employment_period` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`joined_on` text NOT NULL,
	`exited_on` text,
	`hr_system_id` text,
	`import_batch_id` text,
	`team_change_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_change_id`) REFERENCES `team_change`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "employment_period_joined_on" CHECK(date("employment_period"."joined_on") IS "employment_period"."joined_on"),
	CONSTRAINT "employment_period_exited_on" CHECK("employment_period"."exited_on" IS NULL OR date("employment_period"."exited_on") IS "employment_period"."exited_on"),
	CONSTRAINT "employment_period_order" CHECK("employment_period"."exited_on" IS NULL OR "employment_period"."exited_on" >= "employment_period"."joined_on"),
	CONSTRAINT "employment_period_provenance" CHECK("employment_period"."import_batch_id" IS NULL OR "employment_period"."team_change_id" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_employment_period_open` ON `employment_period` (`person_id`) WHERE "employment_period"."exited_on" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_employment_period_person_joined` ON `employment_period` (`person_id`,`joined_on`);--> statement-breakpoint
CREATE TABLE `identity_link` (
	`person_id` text PRIMARY KEY NOT NULL,
	`google_sub` text,
	`bound_email` text,
	`state` text NOT NULL,
	`bound_at` text,
	`disabled_at` text,
	`disabled_reason_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "identity_link_state" CHECK("identity_link"."state" IN ('unbound','active','disabled','rebind_pending')),
	CONSTRAINT "identity_link_created_at" CHECK("identity_link"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "identity_link_updated_at" CHECK("identity_link"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "identity_link_version" CHECK("identity_link"."version" >= 1),
	CONSTRAINT "identity_link_bound_at" CHECK("identity_link"."bound_at" IS NULL OR "identity_link"."bound_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "identity_link_disabled_at" CHECK("identity_link"."disabled_at" IS NULL OR "identity_link"."disabled_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "identity_link_active_sub" CHECK("identity_link"."state" <> 'active' OR "identity_link"."google_sub" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_identity_link_sub` ON `identity_link` (`google_sub`) WHERE "identity_link"."google_sub" IS NOT NULL;--> statement-breakpoint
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
CREATE TABLE `org_unit_head` (
	`id` text PRIMARY KEY NOT NULL,
	`org_unit_id` text NOT NULL,
	`head_person_id` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`head_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "org_unit_head_source" CHECK("org_unit_head"."source" IN ('load','hr')),
	CONSTRAINT "org_unit_head_valid_from" CHECK(date("org_unit_head"."valid_from") IS "org_unit_head"."valid_from"),
	CONSTRAINT "org_unit_head_valid_to" CHECK("org_unit_head"."valid_to" IS NULL OR date("org_unit_head"."valid_to") IS "org_unit_head"."valid_to"),
	CONSTRAINT "org_unit_head_order" CHECK("org_unit_head"."valid_to" IS NULL OR "org_unit_head"."valid_to" > "org_unit_head"."valid_from")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_org_unit_head_open` ON `org_unit_head` (`org_unit_id`) WHERE "org_unit_head"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_org_unit_head_person` ON `org_unit_head` (`head_person_id`,`valid_to`);--> statement-breakpoint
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
CREATE TABLE `person_attribute_history` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`attribute` text NOT NULL,
	`value` text,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`import_batch_id` text,
	`team_change_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_change_id`) REFERENCES `team_change`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "person_attribute_history_attribute" CHECK("person_attribute_history"."attribute" IN ('designation_key','department_id','employment_type','status','location')),
	CONSTRAINT "person_attribute_history_valid_from" CHECK(date("person_attribute_history"."valid_from") IS "person_attribute_history"."valid_from"),
	CONSTRAINT "person_attribute_history_valid_to" CHECK("person_attribute_history"."valid_to" IS NULL OR date("person_attribute_history"."valid_to") IS "person_attribute_history"."valid_to"),
	CONSTRAINT "person_attribute_history_order" CHECK("person_attribute_history"."valid_to" IS NULL OR "person_attribute_history"."valid_to" > "person_attribute_history"."valid_from"),
	CONSTRAINT "person_attribute_history_provenance" CHECK("person_attribute_history"."import_batch_id" IS NULL OR "person_attribute_history"."team_change_id" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_pah_open` ON `person_attribute_history` (`person_id`,`attribute`) WHERE "person_attribute_history"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_pah_asof` ON `person_attribute_history` (`person_id`,`attribute`,`valid_from`);--> statement-breakpoint
CREATE TABLE `person_org_unit` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`org_unit_id` text NOT NULL,
	`kind` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`source` text NOT NULL,
	`import_batch_id` text,
	`team_change_id` text,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`org_unit_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_change_id`) REFERENCES `team_change`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "person_org_unit_kind" CHECK("person_org_unit"."kind" IN ('department','pod')),
	CONSTRAINT "person_org_unit_source" CHECK("person_org_unit"."source" IN ('load','manager','hr','app')),
	CONSTRAINT "person_org_unit_valid_from" CHECK(date("person_org_unit"."valid_from") IS "person_org_unit"."valid_from"),
	CONSTRAINT "person_org_unit_valid_to" CHECK("person_org_unit"."valid_to" IS NULL OR date("person_org_unit"."valid_to") IS "person_org_unit"."valid_to"),
	CONSTRAINT "person_org_unit_order" CHECK("person_org_unit"."valid_to" IS NULL OR "person_org_unit"."valid_to" > "person_org_unit"."valid_from"),
	CONSTRAINT "person_org_unit_pod_is_app" CHECK("person_org_unit"."kind" <> 'pod' OR "person_org_unit"."source" = 'app'),
	CONSTRAINT "person_org_unit_department_not_app" CHECK("person_org_unit"."kind" <> 'department' OR "person_org_unit"."source" <> 'app'),
	CONSTRAINT "person_org_unit_provenance" CHECK("person_org_unit"."import_batch_id" IS NULL OR "person_org_unit"."team_change_id" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_pou_open` ON `person_org_unit` (`person_id`,`kind`) WHERE "person_org_unit"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_pou_unit` ON `person_org_unit` (`org_unit_id`,`valid_from`);--> statement-breakpoint
CREATE TABLE `reporting_line` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`manager_person_id` text NOT NULL,
	`kind` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`voided_at` text,
	`source` text NOT NULL,
	`import_batch_id` text,
	`team_change_id` text,
	`reason_code` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_change_id`) REFERENCES `team_change`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "reporting_line_kind" CHECK("reporting_line"."kind" IN ('primary','dotted')),
	CONSTRAINT "reporting_line_source" CHECK("reporting_line"."source" IN ('load','manager','hr_correction','hr_backdate','succession')),
	CONSTRAINT "reporting_line_valid_from" CHECK(date("reporting_line"."valid_from") IS "reporting_line"."valid_from"),
	CONSTRAINT "reporting_line_valid_to" CHECK("reporting_line"."valid_to" IS NULL OR date("reporting_line"."valid_to") IS "reporting_line"."valid_to"),
	CONSTRAINT "reporting_line_voided_at" CHECK("reporting_line"."voided_at" IS NULL OR "reporting_line"."voided_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "reporting_line_not_self" CHECK("reporting_line"."person_id" <> "reporting_line"."manager_person_id"),
	CONSTRAINT "reporting_line_order" CHECK("reporting_line"."valid_to" IS NULL OR "reporting_line"."valid_to" > "reporting_line"."valid_from"),
	CONSTRAINT "reporting_line_backdate_reason" CHECK("reporting_line"."source" <> 'hr_backdate' OR "reporting_line"."reason_code" IS NOT NULL),
	CONSTRAINT "reporting_line_load" CHECK("reporting_line"."source" <> 'load' OR "reporting_line"."import_batch_id" IS NOT NULL),
	CONSTRAINT "reporting_line_team_change" CHECK("reporting_line"."source" NOT IN ('manager','hr_correction') OR "reporting_line"."team_change_id" IS NOT NULL),
	CONSTRAINT "reporting_line_provenance" CHECK("reporting_line"."import_batch_id" IS NULL OR "reporting_line"."team_change_id" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_reporting_line_open_primary` ON `reporting_line` (`person_id`) WHERE "reporting_line"."kind" = 'primary' AND "reporting_line"."valid_to" IS NULL AND "reporting_line"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_reporting_line_person` ON `reporting_line` (`person_id`,`kind`,`valid_from`);--> statement-breakpoint
CREATE INDEX `ix_reporting_line_manager` ON `reporting_line` (`manager_person_id`,`kind`,`valid_from`);--> statement-breakpoint
CREATE TABLE `team_change` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`requested_by_person_id` text NOT NULL,
	`requested_by_role` text NOT NULL,
	`from_manager_person_id` text,
	`to_manager_person_id` text,
	`to_department_id` text,
	`effective_on` text NOT NULL,
	`details_json` text DEFAULT '{}' NOT NULL,
	`reason_code` text,
	`state` text NOT NULL,
	`decided_by_person_id` text,
	`decided_at` text,
	`expires_on` text,
	`applied_at` text,
	`corrected_by_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_manager_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`corrected_by_id`) REFERENCES `team_change`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "team_change_kind" CHECK("team_change"."kind" IN ('joiner','notice','notice_withdrawn','exit','move','hr_correction')),
	CONSTRAINT "team_change_requested_by_role" CHECK("team_change"."requested_by_role" IN ('manager','hr_admin')),
	CONSTRAINT "team_change_details_json" CHECK(json_valid("team_change"."details_json")),
	CONSTRAINT "team_change_state" CHECK("team_change"."state" IN ('requested','scheduled','applied','declined','withdrawn','expired')),
	CONSTRAINT "team_change_created_at" CHECK("team_change"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "team_change_updated_at" CHECK("team_change"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "team_change_version" CHECK("team_change"."version" >= 1),
	CONSTRAINT "team_change_effective_on" CHECK(date("team_change"."effective_on") IS "team_change"."effective_on"),
	CONSTRAINT "team_change_decided_at" CHECK("team_change"."decided_at" IS NULL OR "team_change"."decided_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "team_change_expires_on" CHECK("team_change"."expires_on" IS NULL OR date("team_change"."expires_on") IS "team_change"."expires_on"),
	CONSTRAINT "team_change_applied_at" CHECK("team_change"."applied_at" IS NULL OR "team_change"."applied_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "team_change_not_self" CHECK("team_change"."requested_by_person_id" <> "team_change"."subject_person_id"),
	CONSTRAINT "team_change_only_moves_wait" CHECK("team_change"."kind" = 'move' OR "team_change"."state" IN ('scheduled','applied','withdrawn')),
	CONSTRAINT "team_change_move" CHECK("team_change"."kind" <> 'move' OR ("team_change"."from_manager_person_id" IS NOT NULL AND "team_change"."to_manager_person_id" IS NOT NULL
        AND "team_change"."from_manager_person_id" <> "team_change"."to_manager_person_id" AND "team_change"."to_manager_person_id" <> "team_change"."subject_person_id"
        AND "team_change"."expires_on" IS NOT NULL)),
	CONSTRAINT "team_change_receiver_decides" CHECK("team_change"."kind" <> 'move' OR "team_change"."state" IN ('requested','withdrawn','expired') OR "team_change"."decided_by_person_id" = "team_change"."to_manager_person_id"),
	CONSTRAINT "team_change_decider" CHECK("team_change"."decided_by_person_id" IS NULL OR "team_change"."decided_by_person_id" <> "team_change"."requested_by_person_id"),
	CONSTRAINT "team_change_hr_correction" CHECK("team_change"."kind" <> 'hr_correction' OR ("team_change"."requested_by_role" = 'hr_admin' AND "team_change"."reason_code" IS NOT NULL)),
	CONSTRAINT "team_change_exit_reason" CHECK("team_change"."kind" <> 'exit' OR "team_change"."reason_code" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_team_change_open_move` ON `team_change` (`subject_person_id`) WHERE "team_change"."kind" = 'move' AND "team_change"."state" IN ('requested','scheduled');--> statement-breakpoint
CREATE INDEX `ix_team_change_receiver` ON `team_change` (`to_manager_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_team_change_subject` ON `team_change` (`subject_person_id`,`effective_on`);--> statement-breakpoint
CREATE INDEX `ix_team_change_due` ON `team_change` (`state`,`effective_on`);--> statement-breakpoint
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
--> statement-breakpoint
CREATE TABLE `population_override` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`mode` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`reason_code` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`approval_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "population_override_mode" CHECK("population_override"."mode" IN ('include','exclude')),
	CONSTRAINT "population_override_created_at" CHECK("population_override"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "population_override_updated_at" CHECK("population_override"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "population_override_version" CHECK("population_override"."version" >= 1),
	CONSTRAINT "population_override_valid_from" CHECK(date("population_override"."valid_from") IS "population_override"."valid_from"),
	CONSTRAINT "population_override_valid_to" CHECK("population_override"."valid_to" IS NULL OR date("population_override"."valid_to") IS "population_override"."valid_to")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_pop_override_open` ON `population_override` (`programme_id`,`subject_person_id`) WHERE "population_override"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_pop_override_subject` ON `population_override` (`subject_person_id`,`valid_to`);--> statement-breakpoint
CREATE TABLE `waiver` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`component_key` text DEFAULT '*' NOT NULL,
	`reason_code` text NOT NULL,
	`note_ct` text,
	`source` text NOT NULL,
	`state` text NOT NULL,
	`waived_by_person_id` text,
	`waived_at` text NOT NULL,
	`reopened_by_person_id` text,
	`reopened_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`waived_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reopened_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "waiver_reason_code" CHECK("waiver"."reason_code" IN ('leave','on_notice','joined_late','exited','transfer','below_tenure','other')),
	CONSTRAINT "waiver_note_ct" CHECK("waiver"."note_ct" IS NULL OR "waiver"."note_ct" LIKE 'v1.%'),
	CONSTRAINT "waiver_source" CHECK("waiver"."source" IN ('hr','system')),
	CONSTRAINT "waiver_state" CHECK("waiver"."state" IN ('active','reopened')),
	CONSTRAINT "waiver_created_at" CHECK("waiver"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "waiver_updated_at" CHECK("waiver"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "waiver_version" CHECK("waiver"."version" >= 1),
	CONSTRAINT "waiver_reopened_at" CHECK("waiver"."reopened_at" IS NULL OR "waiver"."reopened_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "waiver_waived_by" CHECK("waiver"."source" = 'system' OR "waiver"."waived_by_person_id" IS NOT NULL),
	CONSTRAINT "waiver_other_note" CHECK("waiver"."reason_code" <> 'other' OR "waiver"."note_ct" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_waiver_active` ON `waiver` (`cycle_id`,`subject_person_id`,`component_key`) WHERE "waiver"."state" = 'active';--> statement-breakpoint
CREATE INDEX `ix_waiver_subject` ON `waiver` (`subject_person_id`,`state`);--> statement-breakpoint
CREATE TABLE `company_settings_version` (
	`id` text PRIMARY KEY NOT NULL,
	`seq` integer NOT NULL,
	`schema_version` integer NOT NULL,
	`values_json` text NOT NULL,
	`changed_json` text DEFAULT '[]' NOT NULL,
	`base_version_id` text,
	`state` text NOT NULL,
	`effective_from_on` text,
	`reason` text NOT NULL,
	`edited_by_person_id` text NOT NULL,
	`needs_hr_sponsor` integer DEFAULT false NOT NULL,
	`approval_id` text,
	`bootstrap` integer DEFAULT false NOT NULL,
	`approved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`base_version_id`) REFERENCES `company_settings_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`edited_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "company_settings_version_values_json" CHECK(json_valid("company_settings_version"."values_json")),
	CONSTRAINT "company_settings_version_changed_json" CHECK(json_valid("company_settings_version"."changed_json")),
	CONSTRAINT "company_settings_version_state" CHECK("company_settings_version"."state" IN ('draft','pending_approval','approved','rejected','withdrawn')),
	CONSTRAINT "company_settings_version_needs_hr_sponsor" CHECK("company_settings_version"."needs_hr_sponsor" IN (0,1)),
	CONSTRAINT "company_settings_version_bootstrap" CHECK("company_settings_version"."bootstrap" IN (0,1)),
	CONSTRAINT "company_settings_version_created_at" CHECK("company_settings_version"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "company_settings_version_updated_at" CHECK("company_settings_version"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "company_settings_version_version" CHECK("company_settings_version"."version" >= 1),
	CONSTRAINT "company_settings_version_seq" CHECK("company_settings_version"."seq" >= 1),
	CONSTRAINT "company_settings_version_schema_version" CHECK("company_settings_version"."schema_version" >= 1),
	CONSTRAINT "company_settings_version_effective_from_on" CHECK("company_settings_version"."effective_from_on" IS NULL OR date("company_settings_version"."effective_from_on") IS "company_settings_version"."effective_from_on"),
	CONSTRAINT "company_settings_version_reason" CHECK(length("company_settings_version"."reason") BETWEEN 1 AND 300),
	CONSTRAINT "company_settings_version_approved_at" CHECK("company_settings_version"."approved_at" IS NULL OR "company_settings_version"."approved_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "company_settings_version_bootstrap_first" CHECK("company_settings_version"."bootstrap" = 0 OR "company_settings_version"."seq" = 1),
	CONSTRAINT "company_settings_version_approved" CHECK("company_settings_version"."state" <> 'approved' OR "company_settings_version"."approval_id" IS NOT NULL OR "company_settings_version"."bootstrap" = 1),
	CONSTRAINT "company_settings_version_effective" CHECK("company_settings_version"."state" <> 'approved' OR "company_settings_version"."effective_from_on" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_company_settings_version_seq` ON `company_settings_version` (`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_csv_one_open` ON `company_settings_version` (`bootstrap`) WHERE "company_settings_version"."state" IN ('draft','pending_approval');--> statement-breakpoint
CREATE INDEX `ix_csv_effective` ON `company_settings_version` (`state`,`effective_from_on`,`seq`);--> statement-breakpoint
CREATE TABLE `feature_flag` (
	`key` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`scope_json` text DEFAULT '{}' NOT NULL,
	`decision_ref` text,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feature_flag_key" CHECK("feature_flag"."key" IN ('d34_counts_per_level','weekly_auto_finalise','print_history','export_work_ethics_column')),
	CONSTRAINT "feature_flag_enabled" CHECK("feature_flag"."enabled" IN (0,1)),
	CONSTRAINT "feature_flag_scope_json" CHECK(json_valid("feature_flag"."scope_json")),
	CONSTRAINT "feature_flag_created_at" CHECK("feature_flag"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feature_flag_updated_at" CHECK("feature_flag"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "feature_flag_version" CHECK("feature_flag"."version" >= 1)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `programme` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`current_version_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`current_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "programme_kind" CHECK("programme"."kind" IN ('team','talent')),
	CONSTRAINT "programme_state" CHECK("programme"."state" IN ('draft','pilot','live','retired')),
	CONSTRAINT "programme_created_at" CHECK("programme"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "programme_updated_at" CHECK("programme"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "programme_version" CHECK("programme"."version" >= 1),
	CONSTRAINT "programme_key" CHECK(length("programme"."key") BETWEEN 3 AND 60)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_programme_key` ON `programme` (`key`);--> statement-breakpoint
CREATE TABLE `programme_setting` (
	`programme_id` text NOT NULL,
	`key` text NOT NULL,
	`seq` integer NOT NULL,
	`value_json` text NOT NULL,
	`reason_code` text NOT NULL,
	`set_by_person_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`programme_id`, `key`, `seq`),
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "programme_setting_key" CHECK("programme_setting"."key" IN ('live_components','department_head_review','reminder_offsets','ack_due_days')),
	CONSTRAINT "programme_setting_value_json" CHECK(json_valid("programme_setting"."value_json")),
	CONSTRAINT "programme_setting_seq" CHECK("programme_setting"."seq" >= 1)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `programme_version` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`seq` integer NOT NULL,
	`kind` text NOT NULL,
	`parent_version_id` text,
	`schema_version` integer NOT NULL,
	`definition_json` text NOT NULL,
	`sha256` text NOT NULL,
	`source_commit` text NOT NULL,
	`authored_by_email` text NOT NULL,
	`validation_json` text NOT NULL,
	`widens_visibility` integer DEFAULT false NOT NULL,
	`changes_population` integer DEFAULT false NOT NULL,
	`approval_id` text,
	`state` text NOT NULL,
	`effective_from_on` text,
	`published_by_person_id` text,
	`published_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approval`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`published_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "programme_version_kind" CHECK("programme_version"."kind" IN ('full','hotfix')),
	CONSTRAINT "programme_version_definition_json" CHECK(json_valid("programme_version"."definition_json")),
	CONSTRAINT "programme_version_validation_json" CHECK(json_valid("programme_version"."validation_json")),
	CONSTRAINT "programme_version_widens_visibility" CHECK("programme_version"."widens_visibility" IN (0,1)),
	CONSTRAINT "programme_version_changes_population" CHECK("programme_version"."changes_population" IN (0,1)),
	CONSTRAINT "programme_version_state" CHECK("programme_version"."state" IN ('draft','pending_approval','published','superseded','rejected')),
	CONSTRAINT "programme_version_seq" CHECK("programme_version"."seq" >= 1),
	CONSTRAINT "programme_version_schema_version" CHECK("programme_version"."schema_version" >= 1),
	CONSTRAINT "programme_version_sha256" CHECK(length("programme_version"."sha256") = 64),
	CONSTRAINT "programme_version_effective_from_on" CHECK("programme_version"."effective_from_on" IS NULL OR date("programme_version"."effective_from_on") IS "programme_version"."effective_from_on"),
	CONSTRAINT "programme_version_published_at" CHECK("programme_version"."published_at" IS NULL OR "programme_version"."published_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "programme_version_hotfix_parent" CHECK("programme_version"."kind" = 'full' OR "programme_version"."parent_version_id" IS NOT NULL),
	CONSTRAINT "programme_version_published" CHECK("programme_version"."state" <> 'published' OR ("programme_version"."published_by_person_id" IS NOT NULL AND "programme_version"."published_at" IS NOT NULL)),
	CONSTRAINT "programme_version_approval" CHECK(NOT ("programme_version"."widens_visibility" = 1 OR "programme_version"."changes_population" = 1) OR "programme_version"."state" NOT IN ('published','superseded')
        OR "programme_version"."approval_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_pv_state` ON `programme_version` (`programme_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_programme_version_programme_seq` ON `programme_version` (`programme_id`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_programme_version_programme_sha256` ON `programme_version` (`programme_id`,`sha256`);--> statement-breakpoint
CREATE TABLE `acknowledgement` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`target_seq` integer NOT NULL,
	`subject_person_id` text NOT NULL,
	`comment_ct` text,
	`acknowledged_at` text NOT NULL,
	`due_on` text NOT NULL,
	`late` integer NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "acknowledgement_target_type" CHECK("acknowledgement"."target_type" IN ('record','outcome')),
	CONSTRAINT "acknowledgement_comment_ct" CHECK("acknowledgement"."comment_ct" IS NULL OR "acknowledgement"."comment_ct" LIKE 'v1.%'),
	CONSTRAINT "acknowledgement_late" CHECK("acknowledgement"."late" IN (0,1)),
	CONSTRAINT "acknowledgement_target_seq" CHECK("acknowledgement"."target_seq" >= 1),
	CONSTRAINT "acknowledgement_due_on" CHECK(date("acknowledgement"."due_on") IS "acknowledgement"."due_on")
);
--> statement-breakpoint
CREATE INDEX `ix_ack_subject` ON `acknowledgement` (`subject_person_id`,`acknowledged_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_acknowledgement_target` ON `acknowledgement` (`target_type`,`target_id`,`target_seq`);--> statement-breakpoint
CREATE TABLE `action_item` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_person_id` text NOT NULL,
	`origin_record_id` text NOT NULL,
	`origin_seq` integer NOT NULL,
	`owner` text NOT NULL,
	`text_ct` text NOT NULL,
	`due_on` text,
	`state` text NOT NULL,
	`carried_count` integer DEFAULT 0 NOT NULL,
	`closed_in_record_id` text,
	`development_action` integer DEFAULT false NOT NULL,
	`created_on` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`origin_record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`closed_in_record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "action_item_owner" CHECK("action_item"."owner" IN ('self','manager')),
	CONSTRAINT "action_item_text_ct" CHECK("action_item"."text_ct" LIKE 'v1.%'),
	CONSTRAINT "action_item_state" CHECK("action_item"."state" IN ('open','done','dropped')),
	CONSTRAINT "action_item_development_action" CHECK("action_item"."development_action" IN (0,1)),
	CONSTRAINT "action_item_created_at" CHECK("action_item"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "action_item_updated_at" CHECK("action_item"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "action_item_version" CHECK("action_item"."version" >= 1),
	CONSTRAINT "action_item_due_on" CHECK("action_item"."due_on" IS NULL OR date("action_item"."due_on") IS "action_item"."due_on"),
	CONSTRAINT "action_item_carried_count" CHECK("action_item"."carried_count" >= 0),
	CONSTRAINT "action_item_created_on" CHECK(date("action_item"."created_on") IS "action_item"."created_on")
);
--> statement-breakpoint
CREATE INDEX `ix_action_item_subject` ON `action_item` (`subject_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_action_item_origin` ON `action_item` (`origin_record_id`);--> statement-breakpoint
CREATE TABLE `outcome` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`programme_id` text NOT NULL,
	`cycle_id` text NOT NULL,
	`assignment_id` text,
	`subject_person_id` text NOT NULL,
	`reviewer_person_id` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`moment` text NOT NULL,
	`state` text NOT NULL,
	`current_seq` integer DEFAULT 0 NOT NULL,
	`draft_values_json` text,
	`draft_narrative_ct` text,
	`dept_head_state` text DEFAULT 'off' NOT NULL,
	`dept_head_person_id` text,
	`dept_head_return_code` text,
	`release_on` text,
	`released_at` text,
	`released_by_person_id` text,
	`finalised_at` text,
	`auto_finalised` integer DEFAULT false NOT NULL,
	`ack_state` text DEFAULT 'none' NOT NULL,
	`ack_due_on` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignment_id`) REFERENCES `assignment`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dept_head_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`released_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "outcome_kind" CHECK("outcome"."kind" IN ('company_rating','quarter_rating','weekly_score')),
	CONSTRAINT "outcome_moment" CHECK("outcome"."moment" IN ('mid_year','annual','quarter','week')),
	CONSTRAINT "outcome_state" CHECK("outcome"."state" IN ('draft','submitted','returned','approved','released','finalised')),
	CONSTRAINT "outcome_draft_values_json" CHECK("outcome"."draft_values_json" IS NULL OR json_valid("outcome"."draft_values_json")),
	CONSTRAINT "outcome_draft_narrative_ct" CHECK("outcome"."draft_narrative_ct" IS NULL OR "outcome"."draft_narrative_ct" LIKE 'v1.%'),
	CONSTRAINT "outcome_dept_head_state" CHECK("outcome"."dept_head_state" IN ('off','pending','approved','returned','not_required')),
	CONSTRAINT "outcome_auto_finalised" CHECK("outcome"."auto_finalised" IN (0,1)),
	CONSTRAINT "outcome_ack_state" CHECK("outcome"."ack_state" IN ('none','awaiting','acknowledged')),
	CONSTRAINT "outcome_created_at" CHECK("outcome"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "outcome_updated_at" CHECK("outcome"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "outcome_version" CHECK("outcome"."version" >= 1),
	CONSTRAINT "outcome_release_on" CHECK("outcome"."release_on" IS NULL OR date("outcome"."release_on") IS "outcome"."release_on"),
	CONSTRAINT "outcome_released_at" CHECK("outcome"."released_at" IS NULL OR "outcome"."released_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "outcome_finalised_at" CHECK("outcome"."finalised_at" IS NULL OR "outcome"."finalised_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "outcome_ack_due_on" CHECK("outcome"."ack_due_on" IS NULL OR date("outcome"."ack_due_on") IS "outcome"."ack_due_on"),
	CONSTRAINT "outcome_finalised_weekly" CHECK("outcome"."kind" = 'weekly_score' OR "outcome"."state" <> 'finalised'),
	CONSTRAINT "outcome_weekly_states" CHECK("outcome"."kind" <> 'weekly_score' OR "outcome"."state" IN ('draft','finalised')),
	CONSTRAINT "outcome_released" CHECK("outcome"."state" <> 'released' OR "outcome"."released_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `ix_outcome_reviewer` ON `outcome` (`reviewer_person_id`,`state`,`cycle_id`);--> statement-breakpoint
CREATE INDEX `ix_outcome_subject` ON `outcome` (`subject_person_id`,`kind`,`period_to`);--> statement-breakpoint
CREATE INDEX `ix_outcome_cycle` ON `outcome` (`cycle_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_outcome_cycle_subject_kind` ON `outcome` (`cycle_id`,`subject_person_id`,`kind`);--> statement-breakpoint
CREATE TABLE `outcome_version` (
	`outcome_id` text NOT NULL,
	`seq` integer NOT NULL,
	`subject_person_id` text NOT NULL,
	`period_to` text NOT NULL,
	`rating` integer,
	`suggestion` integer,
	`suggestion_num` integer,
	`suggestion_den` integer,
	`suggestion_weeks` integer,
	`suggestion_basis` text,
	`score_num` integer,
	`score_den` integer,
	`score_real` real,
	`work_ethics` integer,
	`work_ethics_changed` integer,
	`work_ethics_check` text,
	`transition` integer DEFAULT false NOT NULL,
	`rating_definition_version_id` text,
	`narrative_ct` text,
	`guardrail_state` text,
	`submitted_by_person_id` text NOT NULL,
	`submitted_at` text NOT NULL,
	`amend_reason_code` text,
	PRIMARY KEY(`outcome_id`, `seq`),
	FOREIGN KEY (`outcome_id`) REFERENCES `outcome`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rating_definition_version_id`) REFERENCES `rating_definition_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`submitted_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "outcome_version_suggestion_basis" CHECK("outcome_version"."suggestion_basis" IS NULL OR "outcome_version"."suggestion_basis" IN ('weekly_scores','insufficient_weeks','none')),
	CONSTRAINT "outcome_version_work_ethics_changed" CHECK("outcome_version"."work_ethics_changed" IS NULL OR "outcome_version"."work_ethics_changed" IN (0,1)),
	CONSTRAINT "outcome_version_work_ethics_check" CHECK("outcome_version"."work_ethics_check" IS NULL OR "outcome_version"."work_ethics_check" IN ('meets','concern')),
	CONSTRAINT "outcome_version_transition" CHECK("outcome_version"."transition" IN (0,1)),
	CONSTRAINT "outcome_version_narrative_ct" CHECK("outcome_version"."narrative_ct" IS NULL OR "outcome_version"."narrative_ct" LIKE 'v1.%'),
	CONSTRAINT "outcome_version_guardrail_state" CHECK("outcome_version"."guardrail_state" IS NULL OR "outcome_version"."guardrail_state" IN ('pass','warned','justified')),
	CONSTRAINT "outcome_version_seq" CHECK("outcome_version"."seq" >= 1),
	CONSTRAINT "outcome_version_rating" CHECK("outcome_version"."rating" IS NULL OR "outcome_version"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "outcome_version_suggestion" CHECK("outcome_version"."suggestion" IS NULL OR "outcome_version"."suggestion" BETWEEN 1 AND 5),
	CONSTRAINT "outcome_version_suggestion_den" CHECK("outcome_version"."suggestion_den" IS NULL OR "outcome_version"."suggestion_den" > 0),
	CONSTRAINT "outcome_version_score_den" CHECK("outcome_version"."score_den" IS NULL OR "outcome_version"."score_den" > 0),
	CONSTRAINT "outcome_version_work_ethics" CHECK("outcome_version"."work_ethics" IS NULL OR "outcome_version"."work_ethics" BETWEEN 1 AND 5),
	CONSTRAINT "outcome_version_amend_reason" CHECK("outcome_version"."seq" = 1 OR "outcome_version"."amend_reason_code" IS NOT NULL),
	CONSTRAINT "outcome_version_suggestion_pair" CHECK(("outcome_version"."suggestion_num" IS NULL) = ("outcome_version"."suggestion_den" IS NULL)),
	CONSTRAINT "outcome_version_score_pair" CHECK(("outcome_version"."score_num" IS NULL) = ("outcome_version"."score_den" IS NULL))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_ov_subject` ON `outcome_version` (`subject_person_id`,`period_to`);--> statement-breakpoint
CREATE TABLE `record` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`programme_id` text NOT NULL,
	`programme_version_id` text NOT NULL,
	`cycle_id` text,
	`assignment_id` text,
	`component_key` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`author_person_id` text NOT NULL,
	`accountable_person_id` text NOT NULL,
	`delegation_id` text,
	`record_on` text NOT NULL,
	`state` text NOT NULL,
	`current_seq` integer DEFAULT 0 NOT NULL,
	`draft_ct` text,
	`draft_saved_at` text,
	`concern_flag` integer,
	`ack_state` text DEFAULT 'none' NOT NULL,
	`ack_due_on` text,
	`outcome_id` text,
	`written_after_change` integer DEFAULT false NOT NULL,
	`first_submitted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignment_id`) REFERENCES `assignment`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`accountable_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`delegation_id`) REFERENCES `delegation`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`outcome_id`) REFERENCES `outcome`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "record_kind" CHECK("record"."kind" IN ('checkin','self_review','manager_review','one_on_one','handoff_note','potential_assessment')),
	CONSTRAINT "record_state" CHECK("record"."state" IN ('draft','submitted','discarded')),
	CONSTRAINT "record_draft_ct" CHECK("record"."draft_ct" IS NULL OR "record"."draft_ct" LIKE 'v1.%'),
	CONSTRAINT "record_concern_flag" CHECK("record"."concern_flag" IS NULL OR "record"."concern_flag" IN (0,1)),
	CONSTRAINT "record_ack_state" CHECK("record"."ack_state" IN ('none','awaiting','acknowledged')),
	CONSTRAINT "record_written_after_change" CHECK("record"."written_after_change" IN (0,1)),
	CONSTRAINT "record_created_at" CHECK("record"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "record_updated_at" CHECK("record"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "record_version" CHECK("record"."version" >= 1),
	CONSTRAINT "record_record_on" CHECK(date("record"."record_on") IS "record"."record_on"),
	CONSTRAINT "record_current_seq" CHECK("record"."current_seq" >= 0),
	CONSTRAINT "record_draft_saved_at" CHECK("record"."draft_saved_at" IS NULL OR "record"."draft_saved_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "record_ack_due_on" CHECK("record"."ack_due_on" IS NULL OR date("record"."ack_due_on") IS "record"."ack_due_on"),
	CONSTRAINT "record_first_submitted_at" CHECK("record"."first_submitted_at" IS NULL OR "record"."first_submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "record_submitted_seq" CHECK("record"."state" <> 'submitted' OR "record"."current_seq" >= 1),
	CONSTRAINT "record_author" CHECK("record"."kind" = 'self_review' OR "record"."author_person_id" <> "record"."subject_person_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_record_assignment_id` ON `record` (`assignment_id`);--> statement-breakpoint
CREATE INDEX `ix_record_subject` ON `record` (`subject_person_id`,`record_on`);--> statement-breakpoint
CREATE INDEX `ix_record_author` ON `record` (`author_person_id`,`state`);--> statement-breakpoint
CREATE INDEX `ix_record_cycle` ON `record` (`cycle_id`,`kind`,`state`);--> statement-breakpoint
CREATE TABLE `record_version` (
	`record_id` text NOT NULL,
	`seq` integer NOT NULL,
	`subject_person_id` text NOT NULL,
	`record_on` text NOT NULL,
	`content_ct` text NOT NULL,
	`concern_flag` integer,
	`action_items_open` integer DEFAULT 0 NOT NULL,
	`submitted_by_person_id` text NOT NULL,
	`on_behalf_of_person_id` text,
	`delegation_id` text,
	`submitted_at` text NOT NULL,
	`amend_reason_code` text,
	PRIMARY KEY(`record_id`, `seq`),
	FOREIGN KEY (`record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`submitted_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`on_behalf_of_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`delegation_id`) REFERENCES `delegation`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "record_version_content_ct" CHECK("record_version"."content_ct" LIKE 'v1.%'),
	CONSTRAINT "record_version_concern_flag" CHECK("record_version"."concern_flag" IS NULL OR "record_version"."concern_flag" IN (0,1)),
	CONSTRAINT "record_version_seq" CHECK("record_version"."seq" >= 1),
	CONSTRAINT "record_version_amend_reason" CHECK("record_version"."seq" = 1 OR "record_version"."amend_reason_code" IS NOT NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_rv_subject` ON `record_version` (`subject_person_id`,`submitted_at`);--> statement-breakpoint
CREATE TABLE `talent_placement` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`assessor_person_id` text NOT NULL,
	`assessment_record_id` text,
	`department_id` text NOT NULL,
	`potential_sum` integer,
	`potential_band` text,
	`performance_band` text,
	`cell` integer,
	`moved` integer DEFAULT false NOT NULL,
	`move_reason_ct` text,
	`flags_json` text DEFAULT '[]' NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assessor_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assessment_record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`department_id`) REFERENCES `org_unit`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "talent_placement_potential_band" CHECK("talent_placement"."potential_band" IS NULL OR "talent_placement"."potential_band" IN ('low','medium','high')),
	CONSTRAINT "talent_placement_performance_band" CHECK("talent_placement"."performance_band" IS NULL OR "talent_placement"."performance_band" IN ('low','medium','high')),
	CONSTRAINT "talent_placement_moved" CHECK("talent_placement"."moved" IN (0,1)),
	CONSTRAINT "talent_placement_move_reason_ct" CHECK("talent_placement"."move_reason_ct" IS NULL OR "talent_placement"."move_reason_ct" LIKE 'v1.%'),
	CONSTRAINT "talent_placement_flags_json" CHECK(json_valid("talent_placement"."flags_json")),
	CONSTRAINT "talent_placement_state" CHECK("talent_placement"."state" IN ('awaiting_assessment','placed','final')),
	CONSTRAINT "talent_placement_created_at" CHECK("talent_placement"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "talent_placement_updated_at" CHECK("talent_placement"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "talent_placement_version" CHECK("talent_placement"."version" >= 1),
	CONSTRAINT "talent_placement_potential_sum" CHECK("talent_placement"."potential_sum" IS NULL OR "talent_placement"."potential_sum" BETWEEN 4 AND 12),
	CONSTRAINT "talent_placement_cell" CHECK("talent_placement"."cell" IS NULL OR "talent_placement"."cell" BETWEEN 1 AND 9),
	CONSTRAINT "talent_placement_move_reason" CHECK("talent_placement"."moved" = 0 OR "talent_placement"."move_reason_ct" IS NOT NULL),
	CONSTRAINT "talent_placement_potential_pair" CHECK(("talent_placement"."potential_sum" IS NULL) = ("talent_placement"."potential_band" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `ix_tp_cycle_dept` ON `talent_placement` (`cycle_id`,`department_id`,`cell`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_talent_placement_cycle_subject` ON `talent_placement` (`cycle_id`,`subject_person_id`);--> statement-breakpoint
CREATE TABLE `sum_access_day` (
	`day_ist` text NOT NULL,
	`action` text NOT NULL,
	`viewer_ref` text NOT NULL,
	`basis` text NOT NULL,
	`events` integer NOT NULL,
	`subjects` integer NOT NULL,
	PRIMARY KEY(`day_ist`, `action`, `viewer_ref`, `basis`)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `sum_completion_manager` (
	`programme_id` text NOT NULL,
	`period_key` text NOT NULL,
	`accountable_person_id` text NOT NULL,
	`department_id` text,
	`eligible` integer NOT NULL,
	`due` integer NOT NULL,
	`on_time` integer NOT NULL,
	`completed` integer NOT NULL,
	`missed` integer NOT NULL,
	`waived` integer NOT NULL,
	`median_days_late_x10` integer,
	`actions_raised` integer NOT NULL,
	`actions_closed` integer NOT NULL,
	`ack_median_days_x10` integer,
	`delegated` integer NOT NULL,
	`refreshed_at` text NOT NULL,
	PRIMARY KEY(`programme_id`, `period_key`, `accountable_person_id`),
	FOREIGN KEY (`accountable_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_scm_department` ON `sum_completion_manager` (`period_key`,`department_id`);--> statement-breakpoint
CREATE TABLE `sum_conversation_person` (
	`period_key` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`conversations` integer NOT NULL,
	`last_conversation_on` text,
	`required` integer NOT NULL,
	`frequency_met` integer NOT NULL,
	`refreshed_at` text NOT NULL,
	PRIMARY KEY(`period_key`, `subject_person_id`),
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sum_conversation_person_frequency_met" CHECK("sum_conversation_person"."frequency_met" IN (0,1))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_scp_subject` ON `sum_conversation_person` (`subject_person_id`,`period_key`);--> statement-breakpoint
CREATE TABLE `sum_distribution` (
	`cycle_id` text NOT NULL,
	`department_id` text NOT NULL,
	`programme_id` text NOT NULL,
	`scale_point` integer NOT NULL,
	`count` integer NOT NULL,
	`refreshed_at` text NOT NULL,
	PRIMARY KEY(`cycle_id`, `department_id`, `programme_id`, `scale_point`),
	CONSTRAINT "sum_distribution_scale_point" CHECK("sum_distribution"."scale_point" BETWEEN 1 AND 5)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `sum_pod_week` (
	`pod_id` text NOT NULL,
	`week_on` text NOT NULL,
	`members` integer NOT NULL,
	`finalised` integer NOT NULL,
	`spend_milli` integer NOT NULL,
	`revenue_milli` integer NOT NULL,
	`ads_produced` integer NOT NULL,
	`winner_ads` integer NOT NULL,
	`eligible_members` integer NOT NULL,
	`score_sum_num` integer NOT NULL,
	`score_den` integer NOT NULL,
	`refreshed_at` text NOT NULL,
	PRIMARY KEY(`pod_id`, `week_on`),
	CONSTRAINT "sum_pod_week_score_den" CHECK("sum_pod_week"."score_den" > 0)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `sum_talent_cell` (
	`cycle_id` text NOT NULL,
	`department_id` text NOT NULL,
	`cell` integer NOT NULL,
	`count` integer NOT NULL,
	`refreshed_at` text NOT NULL,
	PRIMARY KEY(`cycle_id`, `department_id`, `cell`),
	CONSTRAINT "sum_talent_cell_cell" CHECK("sum_talent_cell"."cell" BETWEEN 1 AND 9)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `metric_actual` (
	`subject_person_id` text NOT NULL,
	`week_on` text NOT NULL,
	`seq` integer NOT NULL,
	`cycle_id` text NOT NULL,
	`programme_id` text NOT NULL,
	`import_batch_id` text,
	`source` text NOT NULL,
	`entered_by_person_id` text NOT NULL,
	`values_json` text NOT NULL,
	`correction_reason_code` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`subject_person_id`, `week_on`, `seq`),
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entered_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "metric_actual_source" CHECK("metric_actual"."source" IN ('entry','upload')),
	CONSTRAINT "metric_actual_values_json" CHECK(json_valid("metric_actual"."values_json")),
	CONSTRAINT "metric_actual_week_on" CHECK(date("metric_actual"."week_on") IS "metric_actual"."week_on"),
	CONSTRAINT "metric_actual_seq" CHECK("metric_actual"."seq" >= 1),
	CONSTRAINT "metric_actual_correction_reason" CHECK("metric_actual"."seq" = 1 OR "metric_actual"."correction_reason_code" IS NOT NULL),
	CONSTRAINT "metric_actual_upload_batch" CHECK("metric_actual"."source" <> 'upload' OR "metric_actual"."import_batch_id" IS NOT NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_metric_actual_cycle` ON `metric_actual` (`cycle_id`,`subject_person_id`);--> statement-breakpoint
CREATE INDEX `ix_metric_actual_batch` ON `metric_actual` (`import_batch_id`);--> statement-breakpoint
CREATE TABLE `rating_definition` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`current_version_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`current_version_id`) REFERENCES `rating_definition_version`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rating_definition_created_at" CHECK("rating_definition"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "rating_definition_updated_at" CHECK("rating_definition"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "rating_definition_version" CHECK("rating_definition"."version" >= 1),
	CONSTRAINT "rating_definition_key" CHECK("rating_definition"."key" = 'company_rating')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_rating_definition_key` ON `rating_definition` (`key`);--> statement-breakpoint
CREATE TABLE `rating_definition_version` (
	`id` text PRIMARY KEY NOT NULL,
	`rating_definition_id` text NOT NULL,
	`seq` integer NOT NULL,
	`schema_version` integer NOT NULL,
	`definition_json` text NOT NULL,
	`sha256` text NOT NULL,
	`source_commit` text NOT NULL,
	`authored_by_email` text NOT NULL,
	`state` text NOT NULL,
	`effective_from_on` text,
	`published_by_person_id` text,
	`published_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`rating_definition_id`) REFERENCES `rating_definition`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`published_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rating_definition_version_definition_json" CHECK(json_valid("rating_definition_version"."definition_json")),
	CONSTRAINT "rating_definition_version_state" CHECK("rating_definition_version"."state" IN ('draft','published','superseded','rejected')),
	CONSTRAINT "rating_definition_version_seq" CHECK("rating_definition_version"."seq" >= 1),
	CONSTRAINT "rating_definition_version_sha256" CHECK(length("rating_definition_version"."sha256") = 64),
	CONSTRAINT "rating_definition_version_effective_from_on" CHECK("rating_definition_version"."effective_from_on" IS NULL OR date("rating_definition_version"."effective_from_on") IS "rating_definition_version"."effective_from_on"),
	CONSTRAINT "rating_definition_version_published_at" CHECK("rating_definition_version"."published_at" IS NULL OR "rating_definition_version"."published_at" LIKE '____-__-__T__:__:__.___Z')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_rating_definition_version_definition_seq` ON `rating_definition_version` (`rating_definition_id`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_rating_definition_version_definition_sha256` ON `rating_definition_version` (`rating_definition_id`,`sha256`);--> statement-breakpoint
CREATE TABLE `score` (
	`subject_person_id` text NOT NULL,
	`week_on` text NOT NULL,
	`cycle_id` text NOT NULL,
	`profile_key` text NOT NULL,
	`actual_seq` integer,
	`inputs_json` text DEFAULT '{}' NOT NULL,
	`points_json` text DEFAULT '{}' NOT NULL,
	`state` text NOT NULL,
	`num` integer,
	`den` integer,
	`real` real,
	`computed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`subject_person_id`, `week_on`),
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "score_inputs_json" CHECK(json_valid("score"."inputs_json")),
	CONSTRAINT "score_points_json" CHECK(json_valid("score"."points_json")),
	CONSTRAINT "score_state" CHECK("score"."state" IN ('pending','computed','missing_actuals','missing_target')),
	CONSTRAINT "score_den" CHECK("score"."den" IS NULL OR "score"."den" > 0),
	CONSTRAINT "score_computed_at" CHECK("score"."computed_at" IS NULL OR "score"."computed_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "score_computed" CHECK("score"."state" <> 'computed' OR ("score"."num" IS NOT NULL AND "score"."den" IS NOT NULL))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_score_cycle` ON `score` (`cycle_id`,`state`);--> statement-breakpoint
CREATE TABLE `scorecard_profile_assignment` (
	`id` text PRIMARY KEY NOT NULL,
	`programme_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`profile_key` text NOT NULL,
	`source` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "scorecard_profile_assignment_source" CHECK("scorecard_profile_assignment"."source" IN ('designation_default','owner')),
	CONSTRAINT "scorecard_profile_assignment_created_at" CHECK("scorecard_profile_assignment"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "scorecard_profile_assignment_updated_at" CHECK("scorecard_profile_assignment"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "scorecard_profile_assignment_version" CHECK("scorecard_profile_assignment"."version" >= 1),
	CONSTRAINT "scorecard_profile_assignment_valid_from" CHECK(date("scorecard_profile_assignment"."valid_from") IS "scorecard_profile_assignment"."valid_from"),
	CONSTRAINT "scorecard_profile_assignment_valid_to" CHECK("scorecard_profile_assignment"."valid_to" IS NULL OR date("scorecard_profile_assignment"."valid_to") IS "scorecard_profile_assignment"."valid_to")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_spa_open` ON `scorecard_profile_assignment` (`programme_id`,`subject_person_id`) WHERE "scorecard_profile_assignment"."valid_to" IS NULL;--> statement-breakpoint
CREATE INDEX `ix_spa_subject` ON `scorecard_profile_assignment` (`subject_person_id`,`valid_from`);--> statement-breakpoint
CREATE TABLE `target` (
	`cycle_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`metric_key` text NOT NULL,
	`value_milli` integer NOT NULL,
	`source` text NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`set_by_person_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`cycle_id`, `subject_person_id`, `metric_key`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_by_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "target_source" CHECK("target"."source" IN ('default','manager')),
	CONSTRAINT "target_locked" CHECK("target"."locked" IN (0,1)),
	CONSTRAINT "target_created_at" CHECK("target"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "target_updated_at" CHECK("target"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "target_version" CHECK("target"."version" >= 1),
	CONSTRAINT "target_value_milli" CHECK("target"."value_milli" > 0)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `ix_target_subject` ON `target` (`subject_person_id`,`cycle_id`);--> statement-breakpoint
CREATE TABLE `assignment` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`window_id` text NOT NULL,
	`programme_id` text NOT NULL,
	`component_key` text NOT NULL,
	`kind` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`accountable_person_id` text NOT NULL,
	`actor_role` text NOT NULL,
	`state` text NOT NULL,
	`due_at` text NOT NULL,
	`close_at` text NOT NULL,
	`record_id` text,
	`outcome_id` text,
	`submitted_at` text,
	`reassigned_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`window_id`) REFERENCES `cycle_window`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`accountable_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`record_id`) REFERENCES `record`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`outcome_id`) REFERENCES `outcome`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assignment_kind" CHECK("assignment"."kind" IN ('checkin','self_review','manager_review','one_on_one','company_rating','weekly_review','potential_assessment','feedback_nomination','goal_setting','goal_review')),
	CONSTRAINT "assignment_actor_role" CHECK("assignment"."actor_role" IN ('self','reviewer')),
	CONSTRAINT "assignment_state" CHECK("assignment"."state" IN ('pending','in_progress','submitted','missed','waived','cancelled')),
	CONSTRAINT "assignment_created_at" CHECK("assignment"."created_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "assignment_updated_at" CHECK("assignment"."updated_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "assignment_version" CHECK("assignment"."version" >= 1),
	CONSTRAINT "assignment_submitted_at" CHECK("assignment"."submitted_at" IS NULL OR "assignment"."submitted_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "assignment_submitted" CHECK("assignment"."state" <> 'submitted' OR "assignment"."submitted_at" IS NOT NULL),
	CONSTRAINT "assignment_due" CHECK("assignment"."due_at" <= "assignment"."close_at"),
	CONSTRAINT "assignment_self_kinds" CHECK("assignment"."actor_role" <> 'self' OR "assignment"."kind" IN ('self_review','feedback_nomination'))
);
--> statement-breakpoint
CREATE INDEX `ix_assignment_accountable` ON `assignment` (`accountable_person_id`,`state`,`due_at`);--> statement-breakpoint
CREATE INDEX `ix_assignment_subject` ON `assignment` (`subject_person_id`,`cycle_id`);--> statement-breakpoint
CREATE INDEX `ix_assignment_window` ON `assignment` (`window_id`,`state`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_assignment_cycle_component_subject` ON `assignment` (`cycle_id`,`component_key`,`subject_person_id`);--> statement-breakpoint
CREATE TABLE `assignment_event` (
	`id` text PRIMARY KEY NOT NULL,
	`assignment_id` text NOT NULL,
	`subject_person_id` text NOT NULL,
	`event` text NOT NULL,
	`from_person_id` text,
	`to_person_id` text,
	`actor_type` text NOT NULL,
	`actor_person_id` text,
	`on_behalf_of_person_id` text,
	`reason_code` text,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`assignment_id`) REFERENCES `assignment`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`on_behalf_of_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assignment_event_event" CHECK("assignment_event"."event" IN ('created','started','submitted','missed','waived','reopened','reassigned','returned','extended','cancelled','discarded')),
	CONSTRAINT "assignment_event_actor_type" CHECK("assignment_event"."actor_type" IN ('person','system'))
);
--> statement-breakpoint
CREATE INDEX `ix_assignment_event` ON `assignment_event` (`assignment_id`,`occurred_at`);