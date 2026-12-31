CREATE TABLE "risks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"likelihood" smallint NOT NULL,
	"impact" smallint NOT NULL,
	"owner_id" uuid,
	"mitigation" text,
	"status" text DEFAULT 'open' NOT NULL,
	"review_on" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "risks_number_positive" CHECK ("risks"."number" > 0),
	CONSTRAINT "risks_title_length" CHECK (char_length("risks"."title") between 1 and 200),
	CONSTRAINT "risks_description_length" CHECK ("risks"."description" is null or char_length("risks"."description") between 1 and 4000),
	CONSTRAINT "risks_mitigation_length" CHECK ("risks"."mitigation" is null or char_length("risks"."mitigation") between 1 and 4000),
	CONSTRAINT "risks_likelihood_scale" CHECK ("risks"."likelihood" between 1 and 5),
	CONSTRAINT "risks_impact_scale" CHECK ("risks"."impact" between 1 and 5),
	CONSTRAINT "risks_status_known" CHECK ("risks"."status" in ('open', 'mitigating', 'accepted', 'closed')),
	CONSTRAINT "risks_closed_at" CHECK (("risks"."status" = 'closed') = ("risks"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "risks" ADD CONSTRAINT "risks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risks" ADD CONSTRAINT "risks_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risks" ADD CONSTRAINT "risks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "risks_workspace_number_key" ON "risks" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE INDEX "risks_workspace_status_idx" ON "risks" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "risks_owner_idx" ON "risks" USING btree ("owner_id","review_on");--> statement-breakpoint
CREATE INDEX "risks_created_by_idx" ON "risks" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet', 'document_confirm', 'risk'));