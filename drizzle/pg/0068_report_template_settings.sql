ALTER TABLE "report_templates" ADD COLUMN "branding" text DEFAULT 'waypoint' NOT NULL;--> statement-breakpoint
ALTER TABLE "report_templates" ADD COLUMN "schedule" text DEFAULT 'manual' NOT NULL;