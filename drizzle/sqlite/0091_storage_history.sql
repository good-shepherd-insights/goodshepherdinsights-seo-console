CREATE TABLE `ga4_daily` (
	`project_id` text NOT NULL,
	`date` text NOT NULL,
	`landing_page` text NOT NULL,
	`sessions` integer NOT NULL,
	`active_users` integer NOT NULL,
	`engaged_sessions` integer NOT NULL,
	`key_events` real NOT NULL,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `date`, `landing_page`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `gsc_daily` (
	`project_id` text NOT NULL,
	`date` text NOT NULL,
	`page` text NOT NULL,
	`query` text NOT NULL,
	`clicks` integer NOT NULL,
	`impressions` integer NOT NULL,
	`ctr` real NOT NULL,
	`position` real NOT NULL,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `date`, `page`, `query`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `business_reviews` (
	`project_id` text NOT NULL,
	`review_id` text NOT NULL,
	`cid` text,
	`place_id` text,
	`business_title` text,
	`rating` real,
	`text` text,
	`author` text,
	`published_at` text,
	`owner_answer` text,
	`owner_answered_at` text,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `review_id`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `business_reviews_cid_idx` ON `business_reviews` (`project_id`,`cid`);--> statement-breakpoint
CREATE INDEX `business_reviews_project_captured_idx` ON `business_reviews` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `domain_keyword_rankings` (
	`project_id` text NOT NULL,
	`domain` text NOT NULL,
	`keyword` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`position` integer,
	`url` text,
	`search_volume` integer,
	`traffic` real,
	`cpc` real,
	`keyword_difficulty` integer,
	PRIMARY KEY(`project_id`, `domain`, `keyword`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `domain_keyword_rankings_project_captured_idx` ON `domain_keyword_rankings` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `domain_snapshots` (
	`project_id` text NOT NULL,
	`domain` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`organic_traffic` real,
	`organic_keywords` integer,
	`organic_traffic_value` real,
	`organic_top_1` integer,
	`organic_top_3` integer,
	`organic_top_10` integer,
	`paid_traffic` real,
	`paid_keywords` integer,
	PRIMARY KEY(`project_id`, `domain`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `domain_snapshots_project_captured_idx` ON `domain_snapshots` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `domain_top_pages` (
	`project_id` text NOT NULL,
	`domain` text NOT NULL,
	`url` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`traffic` real,
	`keywords` integer,
	PRIMARY KEY(`project_id`, `domain`, `url`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `domain_top_pages_project_captured_idx` ON `domain_top_pages` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `keyword_metrics_history` (
	`project_id` text NOT NULL,
	`keyword` text NOT NULL,
	`location_code` integer NOT NULL,
	`location_name` text DEFAULT '' NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`search_volume` integer,
	`cpc` real,
	`competition` real,
	`competition_level` text,
	`keyword_difficulty` integer,
	`intent` text,
	PRIMARY KEY(`project_id`, `keyword`, `location_code`, `location_name`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `keyword_metrics_history_project_captured_idx` ON `keyword_metrics_history` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `keyword_monthly_volumes` (
	`project_id` text NOT NULL,
	`keyword` text NOT NULL,
	`location_code` integer NOT NULL,
	`location_name` text DEFAULT '' NOT NULL,
	`language_code` text NOT NULL,
	`month` text NOT NULL,
	`search_volume` integer,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `keyword`, `location_code`, `location_name`, `language_code`, `month`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `keyword_monthly_volumes_project_captured_idx` ON `keyword_monthly_volumes` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `local_serp_results` (
	`project_id` text NOT NULL,
	`keyword` text NOT NULL,
	`area` text NOT NULL,
	`captured_at` text NOT NULL,
	`rank` integer NOT NULL,
	`cid` text,
	`title` text,
	`domain` text,
	`category` text,
	`rating` real,
	`review_count` integer,
	PRIMARY KEY(`project_id`, `keyword`, `area`, `captured_at`, `rank`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `local_serp_results_project_captured_idx` ON `local_serp_results` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `serp_competitors` (
	`project_id` text NOT NULL,
	`keywords` text NOT NULL,
	`domain` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`avg_position` real,
	`median_position` real,
	`visibility` real,
	`traffic` real,
	`keywords_count` integer,
	PRIMARY KEY(`project_id`, `keywords`, `domain`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `serp_competitors_project_captured_idx` ON `serp_competitors` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `serp_results` (
	`snapshot_id` text NOT NULL,
	`position` integer NOT NULL,
	`type` text NOT NULL,
	`domain` text,
	`url` text,
	`title` text,
	PRIMARY KEY(`snapshot_id`, `position`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `serp_snapshots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `serp_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`keyword` text NOT NULL,
	`location_code` integer,
	`location_name` text,
	`language_code` text,
	`device` text,
	`captured_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `serp_snapshots_keyword_idx` ON `serp_snapshots` (`project_id`,`keyword`);--> statement-breakpoint
CREATE INDEX `serp_snapshots_project_captured_idx` ON `serp_snapshots` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `url_inspections` (
	`project_id` text NOT NULL,
	`url` text NOT NULL,
	`captured_at` text NOT NULL,
	`verdict` text,
	`coverage_state` text,
	`indexing_state` text,
	`page_fetch_state` text,
	`robots_txt_state` text,
	`last_crawl_time` text,
	`google_canonical` text,
	`user_canonical` text,
	PRIMARY KEY(`project_id`, `url`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `url_inspections_project_captured_idx` ON `url_inspections` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `ai_cited_pages` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`url` text NOT NULL,
	`platform` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`mentions` integer,
	`ai_search_volume` integer,
	`impressions` integer,
	PRIMARY KEY(`project_id`, `target`, `url`, `platform`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_cited_pages_project_captured_idx` ON `ai_cited_pages` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `ai_mention_snapshots` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`platform` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`mentions` integer,
	`ai_search_volume` integer,
	`impressions` integer,
	PRIMARY KEY(`project_id`, `target`, `platform`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_mention_snapshots_project_captured_idx` ON `ai_mention_snapshots` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `ai_mentions` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`platform` text NOT NULL,
	`question` text NOT NULL,
	`location_code` integer NOT NULL,
	`language_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`answer` text,
	`ai_search_volume` integer,
	`source_urls` text,
	`first_response_at` text,
	`last_response_at` text,
	PRIMARY KEY(`project_id`, `target`, `platform`, `question`, `location_code`, `language_code`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_mentions_project_captured_idx` ON `ai_mentions` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `ai_responses` (
	`project_id` text NOT NULL,
	`model` text NOT NULL,
	`prompt` text NOT NULL,
	`captured_at` text NOT NULL,
	`answer` text,
	`cited_urls` text,
	`fan_out_queries` text,
	`web_search` integer,
	PRIMARY KEY(`project_id`, `model`, `prompt`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_responses_project_captured_idx` ON `ai_responses` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `backlink_history` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`month` text NOT NULL,
	`rank` integer,
	`backlinks` integer,
	`referring_domains` integer,
	`new_backlinks` integer,
	`lost_backlinks` integer,
	`new_referring_domains` integer,
	`lost_referring_domains` integer,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `target`, `month`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `backlink_history_project_captured_idx` ON `backlink_history` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `backlink_pages` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`url` text NOT NULL,
	`captured_at` text NOT NULL,
	`backlinks` integer,
	`referring_domains` integer,
	`rank` integer,
	`broken_backlinks` integer,
	PRIMARY KEY(`project_id`, `target`, `url`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `backlink_pages_project_captured_idx` ON `backlink_pages` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `backlinks` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`url_from` text NOT NULL,
	`url_to` text NOT NULL,
	`domain_from` text,
	`anchor` text,
	`dofollow` integer,
	`domain_from_rank` integer,
	`page_from_rank` integer,
	`spam_score` integer,
	`first_seen` text,
	`last_seen` text,
	`lost_date` text,
	`is_lost` integer,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `target`, `url_from`, `url_to`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `backlinks_project_captured_idx` ON `backlinks` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `business_posts` (
	`project_id` text NOT NULL,
	`post_key` text NOT NULL,
	`cid` text,
	`posted_at` text,
	`text` text,
	`url` text,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `post_key`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `business_posts_project_captured_idx` ON `business_posts` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `business_profile_snapshots` (
	`project_id` text NOT NULL,
	`cid` text NOT NULL,
	`captured_at` text NOT NULL,
	`place_id` text,
	`title` text,
	`category` text,
	`rating` real,
	`review_count` integer,
	`is_claimed` integer,
	`phone` text,
	`website` text,
	`address` text,
	`latitude` real,
	`longitude` real,
	PRIMARY KEY(`project_id`, `cid`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `business_profile_snapshots_project_captured_idx` ON `business_profile_snapshots` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `business_questions` (
	`project_id` text NOT NULL,
	`question_id` text NOT NULL,
	`cid` text,
	`question` text,
	`author` text,
	`asked_at` text,
	`answer` text,
	`answered_at` text,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `question_id`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `business_questions_project_captured_idx` ON `business_questions` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `referring_domains` (
	`project_id` text NOT NULL,
	`target` text NOT NULL,
	`domain` text NOT NULL,
	`backlinks` integer,
	`rank` integer,
	`spam_score` integer,
	`first_seen` text,
	`captured_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `target`, `domain`, `captured_at`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `referring_domains_project_captured_idx` ON `referring_domains` (`project_id`,`captured_at`);--> statement-breakpoint
ALTER TABLE `projects` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `ga4_connections` ADD `history_synced_through` text;--> statement-breakpoint
ALTER TABLE `gsc_connections` ADD `history_synced_through` text;