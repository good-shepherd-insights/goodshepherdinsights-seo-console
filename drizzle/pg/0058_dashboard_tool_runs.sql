CREATE TABLE "tool_run_rows" (
	"run_id" text NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"search_volume" bigint,
	"cpc" real,
	"keyword_difficulty" integer,
	"intent" text,
	"rank" integer,
	"traffic" bigint,
	"backlinks" bigint,
	"spam_score" real,
	CONSTRAINT "tool_run_rows_run_id_position_pk" PRIMARY KEY("run_id","position")
);
--> statement-breakpoint
CREATE TABLE "tool_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"tool" text NOT NULL,
	"target" text NOT NULL,
	"scope" text,
	"location_code" integer,
	"location_name" text,
	"result_count" integer,
	"organic_traffic" bigint,
	"organic_keywords" bigint,
	"ran_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backlink_snapshots" ADD COLUMN "backlinks_spam_score" real;--> statement-breakpoint
ALTER TABLE "tool_run_rows" ADD CONSTRAINT "tool_run_rows_run_id_tool_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."tool_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_runs" ADD CONSTRAINT "tool_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tool_runs_project_tool_target_idx" ON "tool_runs" USING btree ("project_id","tool","target");