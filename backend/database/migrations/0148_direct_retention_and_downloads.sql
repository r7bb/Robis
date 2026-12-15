CREATE TABLE "direct_downloads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"link_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "direct_retention_days" integer;--> statement-breakpoint
ALTER TABLE "direct_downloads" ADD CONSTRAINT "direct_downloads_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_downloads" ADD CONSTRAINT "direct_downloads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "direct_downloads_link_hash_key" ON "direct_downloads" USING btree ("link_hash");--> statement-breakpoint
CREATE INDEX "direct_downloads_expires_idx" ON "direct_downloads" USING btree ("expires_at");