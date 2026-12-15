CREATE TABLE "workflow_provider_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"workflow_key" text NOT NULL,
	"draft_id" uuid,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_provider_calls_outcome" CHECK ("workflow_provider_calls"."outcome" in ('ok', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "generated_body" text;--> statement-breakpoint
ALTER TABLE "workflows" ADD COLUMN "reword" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_provider_calls" ADD CONSTRAINT "workflow_provider_calls_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_provider_calls" ADD CONSTRAINT "workflow_provider_calls_draft_id_project_update_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."project_update_drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workflow_provider_calls_workspace_idx" ON "workflow_provider_calls" USING btree ("workspace_id","workflow_key","created_at");