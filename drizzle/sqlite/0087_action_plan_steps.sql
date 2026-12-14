CREATE TABLE `action_plan_steps` (
	`project_id` text NOT NULL,
	`step_key` text NOT NULL,
	`done_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `step_key`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
