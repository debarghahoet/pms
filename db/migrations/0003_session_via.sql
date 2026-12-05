-- §A1.9 (WI-LL-55): session.via. drizzle-kit rebuilds the table to add the CHECK; the copy leaves via to its
-- default. The rebuild defers foreign keys (08 §13.1): PRAGMA foreign_keys does nothing inside a migration's transaction.
PRAGMA defer_foreign_keys = true;--> statement-breakpoint
CREATE TABLE `__new_session` (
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
	`via` text DEFAULT 'google' NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_privileged" CHECK("__new_session"."privileged" IN (0,1)),
	CONSTRAINT "session_via" CHECK("__new_session"."via" IN ('google','persona')),
	CONSTRAINT "session_idle_limit_s" CHECK("__new_session"."idle_limit_s" IN (900,1800)),
	CONSTRAINT "session_step_up_at" CHECK("__new_session"."step_up_at" IS NULL OR "__new_session"."step_up_at" LIKE '____-__-__T__:__:__.___Z'),
	CONSTRAINT "session_auth_time_at" CHECK("__new_session"."auth_time_at" IS NULL OR "__new_session"."auth_time_at" LIKE '____-__-__T__:__:__.___Z')
) WITHOUT ROWID;
--> statement-breakpoint
INSERT INTO `__new_session`("id_hash", "person_id", "created_at", "last_activity_at", "absolute_expires_at", "idle_limit_s", "privileged", "step_up_at", "auth_time_at", "ip_prefix", "ua_hash") SELECT "id_hash", "person_id", "created_at", "last_activity_at", "absolute_expires_at", "idle_limit_s", "privileged", "step_up_at", "auth_time_at", "ip_prefix", "ua_hash" FROM `session`;--> statement-breakpoint
DROP TABLE `session`;--> statement-breakpoint
ALTER TABLE `__new_session` RENAME TO `session`;--> statement-breakpoint
CREATE INDEX `ix_session_person` ON `session` (`person_id`,`created_at`);