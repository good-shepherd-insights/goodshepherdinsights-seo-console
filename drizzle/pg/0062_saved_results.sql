INSERT INTO "domain_results" ("id", "project_id", "kind", "domain", "request_key", "payload", "fetched_at") SELECT "id", "project_id", 'keyword_research', '', "request_key", "payload", "fetched_at" FROM "keyword_results";--> statement-breakpoint
DROP TABLE "keyword_results" CASCADE;
