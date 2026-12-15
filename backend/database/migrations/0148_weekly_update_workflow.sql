ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD COLUMN "approver_id" uuid;--> statement-breakpoint
ALTER TABLE "project_updates" ADD COLUMN "delegate_id" uuid;--> statement-breakpoint
ALTER TABLE "workflows" ADD COLUMN "zone" text;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_delegate_id_users_id_fk" FOREIGN KEY ("delegate_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'nudge', 'space_reply', 'space_answer', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'ask', 'proposal', 'review_chase', 'update_draft'));