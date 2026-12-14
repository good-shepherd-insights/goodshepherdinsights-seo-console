CREATE TABLE "domain_results" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"kind" text NOT NULL,
	"domain" text NOT NULL,
	"request_key" text NOT NULL,
	"payload" text NOT NULL,
	"fetched_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "domain_results" ADD CONSTRAINT "domain_results_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "domain_results_request_idx" ON "domain_results" USING btree ("project_id","request_key","fetched_at");