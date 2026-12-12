CREATE TABLE "agent_wallet_nonces" (
	"nonce" text PRIMARY KEY NOT NULL,
	"used_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_wallets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"spend_cap_usd" double precision,
	"spent_usd" double precision DEFAULT 0 NOT NULL,
	"expires_at" text,
	"last_used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "agent_wallets_address_unique" UNIQUE("address")
);
--> statement-breakpoint
ALTER TABLE "agent_wallets" ADD CONSTRAINT "agent_wallets_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_wallets" ADD CONSTRAINT "agent_wallets_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_wallets" ADD CONSTRAINT "agent_wallets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_wallets_user_idx" ON "agent_wallets" USING btree ("user_id");