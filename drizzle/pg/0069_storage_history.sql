CREATE TABLE "ga4_daily" (
	"project_id" text NOT NULL,
	"date" text NOT NULL,
	"landing_page" text NOT NULL,
	"sessions" integer NOT NULL,
	"active_users" integer NOT NULL,
	"engaged_sessions" integer NOT NULL,
	"key_events" double precision NOT NULL,
	"captured_at" text NOT NULL,
	CONSTRAINT "ga4_daily_project_id_date_landing_page_pk" PRIMARY KEY("project_id","date","landing_page")
);
--> statement-breakpoint
CREATE TABLE "gsc_daily" (
	"project_id" text NOT NULL,
	"date" text NOT NULL,
	"page" text NOT NULL,
	"query" text NOT NULL,
	"clicks" integer NOT NULL,
	"impressions" integer NOT NULL,
	"ctr" double precision NOT NULL,
	"position" double precision NOT NULL,
	"captured_at" text NOT NULL,
	CONSTRAINT "gsc_daily_project_id_date_page_query_pk" PRIMARY KEY("project_id","date","page","query")
);
--> statement-breakpoint
CREATE TABLE "business_reviews" (
	"project_id" text NOT NULL,
	"review_id" text NOT NULL,
	"cid" text,
	"place_id" text,
	"business_title" text,
	"rating" double precision,
	"text" text,
	"author" text,
	"published_at" text,
	"owner_answer" text,
	"owner_answered_at" text,
	"captured_at" text NOT NULL,
	CONSTRAINT "business_reviews_project_id_review_id_captured_at_pk" PRIMARY KEY("project_id","review_id","captured_at")
);
--> statement-breakpoint
CREATE TABLE "domain_keyword_rankings" (
	"project_id" text NOT NULL,
	"domain" text NOT NULL,
	"keyword" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"position" integer,
	"url" text,
	"search_volume" integer,
	"traffic" double precision,
	"cpc" double precision,
	"keyword_difficulty" integer,
	CONSTRAINT "domain_keyword_rankings_project_id_domain_keyword_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","domain","keyword","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "domain_snapshots" (
	"project_id" text NOT NULL,
	"domain" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"organic_traffic" double precision,
	"organic_keywords" integer,
	"organic_traffic_value" double precision,
	"organic_top_1" integer,
	"organic_top_3" integer,
	"organic_top_10" integer,
	"paid_traffic" double precision,
	"paid_keywords" integer,
	CONSTRAINT "domain_snapshots_project_id_domain_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","domain","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "domain_top_pages" (
	"project_id" text NOT NULL,
	"domain" text NOT NULL,
	"url" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"traffic" double precision,
	"keywords" integer,
	CONSTRAINT "domain_top_pages_project_id_domain_url_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","domain","url","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "keyword_metrics_history" (
	"project_id" text NOT NULL,
	"keyword" text NOT NULL,
	"location_code" integer NOT NULL,
	"location_name" text DEFAULT '' NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"search_volume" integer,
	"cpc" double precision,
	"competition" double precision,
	"competition_level" text,
	"keyword_difficulty" integer,
	"intent" text,
	CONSTRAINT "keyword_metrics_history_project_id_keyword_location_code_location_name_language_code_captured_at_pk" PRIMARY KEY("project_id","keyword","location_code","location_name","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "keyword_monthly_volumes" (
	"project_id" text NOT NULL,
	"keyword" text NOT NULL,
	"location_code" integer NOT NULL,
	"location_name" text DEFAULT '' NOT NULL,
	"language_code" text NOT NULL,
	"month" text NOT NULL,
	"search_volume" integer,
	"captured_at" text NOT NULL,
	CONSTRAINT "keyword_monthly_volumes_project_id_keyword_location_code_location_name_language_code_month_pk" PRIMARY KEY("project_id","keyword","location_code","location_name","language_code","month")
);
--> statement-breakpoint
CREATE TABLE "local_serp_results" (
	"project_id" text NOT NULL,
	"keyword" text NOT NULL,
	"area" text NOT NULL,
	"captured_at" text NOT NULL,
	"rank" integer NOT NULL,
	"cid" text,
	"title" text,
	"domain" text,
	"category" text,
	"rating" double precision,
	"review_count" integer,
	CONSTRAINT "local_serp_results_project_id_keyword_area_captured_at_rank_pk" PRIMARY KEY("project_id","keyword","area","captured_at","rank")
);
--> statement-breakpoint
CREATE TABLE "serp_competitors" (
	"project_id" text NOT NULL,
	"keywords" text NOT NULL,
	"domain" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"avg_position" double precision,
	"median_position" double precision,
	"visibility" double precision,
	"traffic" double precision,
	"keywords_count" integer,
	CONSTRAINT "serp_competitors_project_id_keywords_domain_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","keywords","domain","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "serp_results" (
	"snapshot_id" text NOT NULL,
	"position" integer NOT NULL,
	"type" text NOT NULL,
	"domain" text,
	"url" text,
	"title" text,
	CONSTRAINT "serp_results_snapshot_id_position_pk" PRIMARY KEY("snapshot_id","position")
);
--> statement-breakpoint
CREATE TABLE "serp_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"keyword" text NOT NULL,
	"location_code" integer,
	"location_name" text,
	"language_code" text,
	"device" text,
	"captured_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "url_inspections" (
	"project_id" text NOT NULL,
	"url" text NOT NULL,
	"captured_at" text NOT NULL,
	"verdict" text,
	"coverage_state" text,
	"indexing_state" text,
	"page_fetch_state" text,
	"robots_txt_state" text,
	"last_crawl_time" text,
	"google_canonical" text,
	"user_canonical" text,
	CONSTRAINT "url_inspections_project_id_url_captured_at_pk" PRIMARY KEY("project_id","url","captured_at")
);
--> statement-breakpoint
CREATE TABLE "ai_cited_pages" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"url" text NOT NULL,
	"platform" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"mentions" integer,
	"ai_search_volume" integer,
	"impressions" integer,
	CONSTRAINT "ai_cited_pages_project_id_target_url_platform_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","target","url","platform","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "ai_mention_snapshots" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"platform" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"mentions" integer,
	"ai_search_volume" integer,
	"impressions" integer,
	CONSTRAINT "ai_mention_snapshots_project_id_target_platform_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","target","platform","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "ai_mentions" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"platform" text NOT NULL,
	"question" text NOT NULL,
	"location_code" integer NOT NULL,
	"language_code" text NOT NULL,
	"captured_at" text NOT NULL,
	"answer" text,
	"ai_search_volume" integer,
	"source_urls" text,
	"first_response_at" text,
	"last_response_at" text,
	CONSTRAINT "ai_mentions_project_id_target_platform_question_location_code_language_code_captured_at_pk" PRIMARY KEY("project_id","target","platform","question","location_code","language_code","captured_at")
);
--> statement-breakpoint
CREATE TABLE "ai_responses" (
	"project_id" text NOT NULL,
	"model" text NOT NULL,
	"prompt" text NOT NULL,
	"captured_at" text NOT NULL,
	"answer" text,
	"cited_urls" text,
	"fan_out_queries" text,
	"web_search" boolean,
	CONSTRAINT "ai_responses_project_id_model_prompt_captured_at_pk" PRIMARY KEY("project_id","model","prompt","captured_at")
);
--> statement-breakpoint
CREATE TABLE "backlink_history" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"month" text NOT NULL,
	"rank" integer,
	"backlinks" integer,
	"referring_domains" integer,
	"new_backlinks" integer,
	"lost_backlinks" integer,
	"new_referring_domains" integer,
	"lost_referring_domains" integer,
	"captured_at" text NOT NULL,
	CONSTRAINT "backlink_history_project_id_target_month_pk" PRIMARY KEY("project_id","target","month")
);
--> statement-breakpoint
CREATE TABLE "backlink_pages" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"url" text NOT NULL,
	"captured_at" text NOT NULL,
	"backlinks" integer,
	"referring_domains" integer,
	"rank" integer,
	"broken_backlinks" integer,
	CONSTRAINT "backlink_pages_project_id_target_url_captured_at_pk" PRIMARY KEY("project_id","target","url","captured_at")
);
--> statement-breakpoint
CREATE TABLE "backlinks" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"url_from" text NOT NULL,
	"url_to" text NOT NULL,
	"domain_from" text,
	"anchor" text,
	"dofollow" boolean,
	"domain_from_rank" integer,
	"page_from_rank" integer,
	"spam_score" integer,
	"first_seen" text,
	"last_seen" text,
	"lost_date" text,
	"is_lost" boolean,
	"captured_at" text NOT NULL,
	CONSTRAINT "backlinks_project_id_target_url_from_url_to_captured_at_pk" PRIMARY KEY("project_id","target","url_from","url_to","captured_at")
);
--> statement-breakpoint
CREATE TABLE "business_posts" (
	"project_id" text NOT NULL,
	"post_key" text NOT NULL,
	"cid" text,
	"posted_at" text,
	"text" text,
	"url" text,
	"captured_at" text NOT NULL,
	CONSTRAINT "business_posts_project_id_post_key_captured_at_pk" PRIMARY KEY("project_id","post_key","captured_at")
);
--> statement-breakpoint
CREATE TABLE "business_profile_snapshots" (
	"project_id" text NOT NULL,
	"cid" text NOT NULL,
	"captured_at" text NOT NULL,
	"place_id" text,
	"title" text,
	"category" text,
	"rating" double precision,
	"review_count" integer,
	"is_claimed" boolean,
	"phone" text,
	"website" text,
	"address" text,
	"latitude" double precision,
	"longitude" double precision,
	CONSTRAINT "business_profile_snapshots_project_id_cid_captured_at_pk" PRIMARY KEY("project_id","cid","captured_at")
);
--> statement-breakpoint
CREATE TABLE "business_questions" (
	"project_id" text NOT NULL,
	"question_id" text NOT NULL,
	"cid" text,
	"question" text,
	"author" text,
	"asked_at" text,
	"answer" text,
	"answered_at" text,
	"captured_at" text NOT NULL,
	CONSTRAINT "business_questions_project_id_question_id_captured_at_pk" PRIMARY KEY("project_id","question_id","captured_at")
);
--> statement-breakpoint
CREATE TABLE "referring_domains" (
	"project_id" text NOT NULL,
	"target" text NOT NULL,
	"domain" text NOT NULL,
	"backlinks" integer,
	"rank" integer,
	"spam_score" integer,
	"first_seen" text,
	"captured_at" text NOT NULL,
	CONSTRAINT "referring_domains_project_id_target_domain_captured_at_pk" PRIMARY KEY("project_id","target","domain","captured_at")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "deleted_at" text;--> statement-breakpoint
ALTER TABLE "ga4_connections" ADD COLUMN "history_synced_through" text;--> statement-breakpoint
ALTER TABLE "gsc_connections" ADD COLUMN "history_synced_through" text;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD CONSTRAINT "ga4_daily_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_daily" ADD CONSTRAINT "gsc_daily_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_reviews" ADD CONSTRAINT "business_reviews_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_keyword_rankings" ADD CONSTRAINT "domain_keyword_rankings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_snapshots" ADD CONSTRAINT "domain_snapshots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_top_pages" ADD CONSTRAINT "domain_top_pages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_metrics_history" ADD CONSTRAINT "keyword_metrics_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_monthly_volumes" ADD CONSTRAINT "keyword_monthly_volumes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_serp_results" ADD CONSTRAINT "local_serp_results_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serp_competitors" ADD CONSTRAINT "serp_competitors_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serp_results" ADD CONSTRAINT "serp_results_snapshot_id_serp_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."serp_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serp_snapshots" ADD CONSTRAINT "serp_snapshots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "url_inspections" ADD CONSTRAINT "url_inspections_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_cited_pages" ADD CONSTRAINT "ai_cited_pages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_mention_snapshots" ADD CONSTRAINT "ai_mention_snapshots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_mentions" ADD CONSTRAINT "ai_mentions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_responses" ADD CONSTRAINT "ai_responses_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backlink_history" ADD CONSTRAINT "backlink_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backlink_pages" ADD CONSTRAINT "backlink_pages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backlinks" ADD CONSTRAINT "backlinks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_posts" ADD CONSTRAINT "business_posts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_profile_snapshots" ADD CONSTRAINT "business_profile_snapshots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_questions" ADD CONSTRAINT "business_questions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referring_domains" ADD CONSTRAINT "referring_domains_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_reviews_cid_idx" ON "business_reviews" USING btree ("project_id","cid");--> statement-breakpoint
CREATE INDEX "business_reviews_project_captured_idx" ON "business_reviews" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "domain_keyword_rankings_project_captured_idx" ON "domain_keyword_rankings" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "domain_snapshots_project_captured_idx" ON "domain_snapshots" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "domain_top_pages_project_captured_idx" ON "domain_top_pages" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "keyword_metrics_history_project_captured_idx" ON "keyword_metrics_history" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "keyword_monthly_volumes_project_captured_idx" ON "keyword_monthly_volumes" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "local_serp_results_project_captured_idx" ON "local_serp_results" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "serp_competitors_project_captured_idx" ON "serp_competitors" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "serp_snapshots_keyword_idx" ON "serp_snapshots" USING btree ("project_id","keyword");--> statement-breakpoint
CREATE INDEX "serp_snapshots_project_captured_idx" ON "serp_snapshots" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "url_inspections_project_captured_idx" ON "url_inspections" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "ai_cited_pages_project_captured_idx" ON "ai_cited_pages" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "ai_mention_snapshots_project_captured_idx" ON "ai_mention_snapshots" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "ai_mentions_project_captured_idx" ON "ai_mentions" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "ai_responses_project_captured_idx" ON "ai_responses" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "backlink_history_project_captured_idx" ON "backlink_history" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "backlink_pages_project_captured_idx" ON "backlink_pages" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "backlinks_project_captured_idx" ON "backlinks" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "business_posts_project_captured_idx" ON "business_posts" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "business_profile_snapshots_project_captured_idx" ON "business_profile_snapshots" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "business_questions_project_captured_idx" ON "business_questions" USING btree ("project_id","captured_at");--> statement-breakpoint
CREATE INDEX "referring_domains_project_captured_idx" ON "referring_domains" USING btree ("project_id","captured_at");