CREATE TABLE `domain_results` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`domain` text NOT NULL,
	`request_key` text NOT NULL,
	`payload` text NOT NULL,
	`fetched_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `domain_results_request_idx` ON `domain_results` (`project_id`,`request_key`,`fetched_at`);