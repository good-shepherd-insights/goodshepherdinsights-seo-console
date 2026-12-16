CREATE TABLE "dashboard_analysis_cards" (
	"user_id" text NOT NULL,
	"project_id" text NOT NULL,
	"analysis_id" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "dashboard_analysis_cards_user_id_project_id_analysis_id_pk" PRIMARY KEY("user_id","project_id","analysis_id")
);
--> statement-breakpoint
CREATE TABLE "bing_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"site_url" text,
	"connected_by_user_id" text NOT NULL,
	"access_token" text NOT NULL,
	"refresh_token" text,
	"access_token_expires_at" text NOT NULL,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL,
	"updated_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_write_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"site_url" text NOT NULL,
	"target_url" text NOT NULL,
	"attestation_version" text NOT NULL,
	"attested" boolean NOT NULL,
	"result" text NOT NULL,
	"error" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_write_locks" (
	"key" text PRIMARY KEY NOT NULL,
	"locked_until" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gsc_connections" ADD COLUMN "sitemap_writes_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gsc_connections" ADD COLUMN "indexing_writes_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dashboard_analysis_cards" ADD CONSTRAINT "dashboard_analysis_cards_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_analysis_cards" ADD CONSTRAINT "dashboard_analysis_cards_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bing_connections" ADD CONSTRAINT "bing_connections_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bing_connections" ADD CONSTRAINT "bing_connections_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_write_attempts" ADD CONSTRAINT "google_write_attempts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dashboard_analysis_cards_project_idx" ON "dashboard_analysis_cards" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bing_connections_project_idx" ON "bing_connections" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "bing_connections_organization_idx" ON "bing_connections" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "google_write_attempts_site_idx" ON "google_write_attempts" USING btree ("kind","site_url","created_at");--> statement-breakpoint
CREATE INDEX "google_write_attempts_target_idx" ON "google_write_attempts" USING btree ("kind","target_url","created_at");