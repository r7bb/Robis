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
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "workflow_approver_id" uuid;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_person_id_users_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_chases_spell_stage_key" ON "review_chases" USING btree ("issue_id","spell_from","stage");--> statement-breakpoint
CREATE INDEX "review_chases_person_idx" ON "review_chases" USING btree ("person_id","created_at");--> statement-breakpoint
CREATE INDEX "review_chases_workspace_idx" ON "review_chases" USING btree ("workspace_id","created_at");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workflow_approver_id_users_id_fk" FOREIGN KEY ("workflow_approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'nudge', 'space_reply', 'space_answer', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'ask', 'proposal', 'review_chase'));