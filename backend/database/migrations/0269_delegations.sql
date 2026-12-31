CREATE TABLE "delegations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"what" text NOT NULL,
	"limit_text" text,
	"holder_kind" text NOT NULL,
	"seat_id" uuid,
	"person_id" uuid,
	"may_pass_on" boolean DEFAULT false NOT NULL,
	"decision_id" uuid,
	"source_text" text,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"review_on" date NOT NULL,
	"ended_on" date,
	"ended_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delegations_what_length" CHECK (char_length("delegations"."what") between 1 and 120),
	CONSTRAINT "delegations_limit_length" CHECK ("delegations"."limit_text" is null or char_length("delegations"."limit_text") between 1 and 60),
	CONSTRAINT "delegations_source_length" CHECK ("delegations"."source_text" is null or char_length("delegations"."source_text") between 1 and 200),
	CONSTRAINT "delegations_holder_kind" CHECK ("delegations"."holder_kind" in ('seat', 'person')),
	CONSTRAINT "delegations_holder_column" CHECK (("delegations"."holder_kind" = 'seat' and "delegations"."person_id" is null) or ("delegations"."holder_kind" = 'person' and "delegations"."seat_id" is null)),
	CONSTRAINT "delegations_days" CHECK ("delegations"."ends_on" is null or "delegations"."ends_on" >= "delegations"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_person_id_users_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delegations_workspace_idx" ON "delegations" USING btree ("workspace_id","review_on");--> statement-breakpoint
CREATE INDEX "delegations_seat_idx" ON "delegations" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "delegations_person_idx" ON "delegations" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "delegations_decision_idx" ON "delegations" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "delegations_created_by_idx" ON "delegations" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "delegations_ended_by_idx" ON "delegations" USING btree ("ended_by");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet', 'document_confirm', 'risk', 'survey', 'delegation'));--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
