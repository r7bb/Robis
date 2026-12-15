CREATE TABLE "workflows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"agent_id" uuid,
	"enabled" boolean DEFAULT false NOT NULL,
	"paused_at" timestamp with time zone,
	"pause_note" text,
	"direct_priority" boolean DEFAULT false NOT NULL,
	"direct_labels" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflows_key" CHECK ("workflows"."key" in ('triage', 'stale_reviews', 'weekly_update'))
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "workflows_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workflows_workspace_key_key" ON "workflows" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "workflows_agent_idx" ON "workflows" USING btree ("agent_id");