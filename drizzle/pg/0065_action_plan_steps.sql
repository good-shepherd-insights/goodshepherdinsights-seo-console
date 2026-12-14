CREATE TABLE "action_plan_steps" (
	"project_id" text NOT NULL,
	"step_key" text NOT NULL,
	"done_at" text NOT NULL,
	CONSTRAINT "action_plan_steps_project_id_step_key_pk" PRIMARY KEY("project_id","step_key")
);
--> statement-breakpoint
ALTER TABLE "action_plan_steps" ADD CONSTRAINT "action_plan_steps_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;