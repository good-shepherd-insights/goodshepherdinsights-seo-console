CREATE TABLE `tool_run_rows` (
	`run_id` text NOT NULL,
	`position` integer NOT NULL,
	`label` text NOT NULL,
	`search_volume` integer,
	`cpc` real,
	`keyword_difficulty` integer,
	`intent` text,
	`rank` integer,
	`traffic` integer,
	`backlinks` integer,
	`spam_score` real,
	PRIMARY KEY(`run_id`, `position`),
	FOREIGN KEY (`run_id`) REFERENCES `tool_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tool_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`tool` text NOT NULL,
	`target` text NOT NULL,
	`scope` text,
	`location_code` integer,
	`location_name` text,
	`result_count` integer,
	`organic_traffic` integer,
	`organic_keywords` integer,
	`ran_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tool_runs_project_tool_target_idx` ON `tool_runs` (`project_id`,`tool`,`target`);--> statement-breakpoint
ALTER TABLE `backlink_snapshots` ADD `backlinks_spam_score` real;