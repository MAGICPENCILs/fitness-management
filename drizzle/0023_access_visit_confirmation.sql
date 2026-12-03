ALTER TABLE `access_logs` ADD `checked_in_at` timestamp;--> statement-breakpoint
ALTER TABLE `access_logs` ADD `checked_out_at` timestamp;--> statement-breakpoint
ALTER TABLE `access_logs` ADD CONSTRAINT `access_logs_confirmed_entry_check` CHECK (`checked_in_at` is null or `result` = 'APPROVED');--> statement-breakpoint
ALTER TABLE `access_logs` ADD CONSTRAINT `access_logs_checkout_order_check` CHECK (`checked_out_at` is null or (`checked_in_at` is not null and `checked_out_at` >= `checked_in_at`));--> statement-breakpoint
CREATE INDEX `access_logs_branch_open_visit_idx` ON `access_logs` (`branch_id`,`checked_out_at`,`checked_in_at`);