CREATE TABLE "dashboard_setup_progress" (
	"user_id" text NOT NULL,
	"project_id" text NOT NULL,
	"current_step" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "dashboard_setup_progress_user_id_project_id_pk" PRIMARY KEY("user_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "dashboard_setup_progress" ADD CONSTRAINT "dashboard_setup_progress_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_setup_progress" ADD CONSTRAINT "dashboard_setup_progress_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dashboard_setup_progress_project_idx" ON "dashboard_setup_progress" USING btree ("project_id");