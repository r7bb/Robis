CREATE TABLE "review_chases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"spell_from" timestamp with time zone NOT NULL,
	"stage" text NOT NULL,
	"person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_chases_stage" CHECK ("review_chases"."stage" in ('nudge', 'comment', 'approver'))
);
--> statement-breakpoint
CREATE TABLE "workflow_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"workflow" text,
	"agent_id" uuid NOT NULL,
	"step" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"change" jsonb NOT NULL,
	"approver_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_proposals_decided_whole" CHECK (("workflow_proposals"."status" in ('pending', 'expired')) = ("workflow_proposals"."decided_at" is null))
);
--> statement-breakpoint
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
	"zone" text,
	"reword" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflows_key" CHECK ("workflows"."key" in ('triage', 'stale_reviews', 'weekly_update'))
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "approver_id" uuid;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "generated_body" text;--> statement-breakpoint
ALTER TABLE "project_updates" ADD COLUMN "delegate_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "workflow_approver_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "workflows_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_person_id_users_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_provider_calls" ADD CONSTRAINT "workflow_provider_calls_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_provider_calls" ADD CONSTRAINT "workflow_provider_calls_draft_id_project_update_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."project_update_drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_chases_spell_stage_key" ON "review_chases" USING btree ("issue_id","spell_from","stage");--> statement-breakpoint
CREATE INDEX "review_chases_person_idx" ON "review_chases" USING btree ("person_id","created_at");--> statement-breakpoint
CREATE INDEX "review_chases_workspace_idx" ON "review_chases" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_proposals_one_pending_key" ON "workflow_proposals" USING btree ("agent_id","issue_id","step") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_issue_pending_idx" ON "workflow_proposals" USING btree ("issue_id") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_expiry_idx" ON "workflow_proposals" USING btree ("expires_at") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_workspace_created_idx" ON "workflow_proposals" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "workflow_proposals_approver_idx" ON "workflow_proposals" USING btree ("approver_id");--> statement-breakpoint
CREATE INDEX "workflow_proposals_decided_by_idx" ON "workflow_proposals" USING btree ("decided_by");--> statement-breakpoint
CREATE INDEX "workflow_proposals_agent_idx" ON "workflow_proposals" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "workflow_provider_calls_workspace_idx" ON "workflow_provider_calls" USING btree ("workspace_id","workflow_key","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workflows_workspace_key_key" ON "workflows" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "workflows_agent_idx" ON "workflows" USING btree ("agent_id");--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_delegate_id_users_id_fk" FOREIGN KEY ("delegate_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workflow_approver_id_users_id_fk" FOREIGN KEY ("workflow_approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'nudge', 'space_reply', 'space_answer', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft'));