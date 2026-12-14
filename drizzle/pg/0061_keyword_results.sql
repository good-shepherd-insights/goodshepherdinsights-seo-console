CREATE TABLE "keyword_results" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"request_key" text NOT NULL,
	"payload" text NOT NULL,
	"fetched_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "keyword_results" ADD CONSTRAINT "keyword_results_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "keyword_results_request_idx" ON "keyword_results" USING btree ("project_id","request_key","fetched_at");