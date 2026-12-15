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
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_proposals_one_pending_key" ON "workflow_proposals" USING btree ("agent_id","issue_id","step") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_issue_pending_idx" ON "workflow_proposals" USING btree ("issue_id") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_expiry_idx" ON "workflow_proposals" USING btree ("expires_at") WHERE "workflow_proposals"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workflow_proposals_workspace_created_idx" ON "workflow_proposals" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "workflow_proposals_approver_idx" ON "workflow_proposals" USING btree ("approver_id");--> statement-breakpoint
CREATE INDEX "workflow_proposals_decided_by_idx" ON "workflow_proposals" USING btree ("decided_by");--> statement-breakpoint
CREATE INDEX "workflow_proposals_agent_idx" ON "workflow_proposals" USING btree ("agent_id");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'nudge', 'space_reply', 'space_answer', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'ask', 'proposal'));