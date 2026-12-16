CREATE TABLE `dashboard_analysis_cards` (
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`analysis_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `project_id`, `analysis_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `dashboard_analysis_cards_project_idx` ON `dashboard_analysis_cards` (`project_id`);--> statement-breakpoint
CREATE TABLE `bing_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`site_url` text,
	`connected_by_user_id` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`access_token_expires_at` text NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	`updated_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bing_connections_project_idx` ON `bing_connections` (`project_id`);--> statement-breakpoint
CREATE INDEX `bing_connections_organization_idx` ON `bing_connections` (`organization_id`);--> statement-breakpoint
CREATE TABLE `google_write_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`site_url` text NOT NULL,
	`target_url` text NOT NULL,
	`attestation_version` text NOT NULL,
	`attested` integer NOT NULL,
	`result` text NOT NULL,
	`error` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `google_write_attempts_site_idx` ON `google_write_attempts` (`kind`,`site_url`,`created_at`);--> statement-breakpoint
CREATE INDEX `google_write_attempts_target_idx` ON `google_write_attempts` (`kind`,`target_url`,`created_at`);--> statement-breakpoint
CREATE TABLE `google_write_locks` (
	`key` text PRIMARY KEY NOT NULL,
	`locked_until` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `gsc_connections` ADD `sitemap_writes_allowed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `gsc_connections` ADD `indexing_writes_allowed` integer DEFAULT false NOT NULL;