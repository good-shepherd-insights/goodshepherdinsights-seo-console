ALTER TABLE "domain_results" ADD COLUMN "location_code" integer;--> statement-breakpoint
ALTER TABLE "domain_results" ADD COLUMN "location_name" text;--> statement-breakpoint
ALTER TABLE "domain_results" ADD COLUMN "language_code" text;--> statement-breakpoint
ALTER TABLE "domain_results" ADD COLUMN "reported_location_code" integer;--> statement-breakpoint
ALTER TABLE "domain_results" ADD COLUMN "reported_location_name" text;