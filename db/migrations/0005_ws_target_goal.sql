ALTER TABLE `ws_target` ADD `objective_id` text REFERENCES ws_objective(id);--> statement-breakpoint
CREATE INDEX `ix_ws_target_objective` ON `ws_target` (`objective_id`,`state`);