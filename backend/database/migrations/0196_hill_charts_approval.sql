CREATE TABLE "hill_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"subject_kind" text NOT NULL,
	"position" smallint NOT NULL,
	"moved_by" uuid,
	"moved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hill_positions_kind" CHECK ("hill_positions"."subject_kind" in ('milestone', 'issue')),
	CONSTRAINT "hill_positions_range" CHECK ("hill_positions"."position" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "approval_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "approval_asked_by" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "require_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "approver_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "hill_positions" ADD CONSTRAINT "hill_positions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hill_positions" ADD CONSTRAINT "hill_positions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hill_positions" ADD CONSTRAINT "hill_positions_moved_by_users_id_fk" FOREIGN KEY ("moved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hill_positions_subject_idx" ON "hill_positions" USING btree ("project_id","subject_id","moved_at");--> statement-breakpoint
CREATE INDEX "hill_positions_workspace_idx" ON "hill_positions" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_approval_asked_by_users_id_fk" FOREIGN KEY ("approval_asked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked'));