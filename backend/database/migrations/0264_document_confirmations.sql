CREATE TABLE "document_confirm_people" (
	"round_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_hash" text,
	CONSTRAINT "document_confirm_people_round_id_user_id_pk" PRIMARY KEY("round_id","user_id"),
	CONSTRAINT "document_confirm_people_confirmed" CHECK (("document_confirm_people"."confirmed_at" is null) = ("document_confirm_people"."confirmed_hash" is null)),
	CONSTRAINT "document_confirm_people_hash" CHECK ("document_confirm_people"."confirmed_hash" is null or "document_confirm_people"."confirmed_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "document_confirm_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"asked_by" uuid,
	"everyone" boolean DEFAULT false NOT NULL,
	"due_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"last_reminded_at" timestamp with time zone,
	CONSTRAINT "document_confirm_rounds_hash" CHECK ("document_confirm_rounds"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "document_confirm_people" ADD CONSTRAINT "document_confirm_people_round_id_document_confirm_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."document_confirm_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_confirm_people" ADD CONSTRAINT "document_confirm_people_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_confirm_people" ADD CONSTRAINT "document_confirm_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_confirm_rounds" ADD CONSTRAINT "document_confirm_rounds_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_confirm_rounds" ADD CONSTRAINT "document_confirm_rounds_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_confirm_rounds" ADD CONSTRAINT "document_confirm_rounds_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_confirm_people_workspace_idx" ON "document_confirm_people" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "document_confirm_people_user_idx" ON "document_confirm_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "document_confirm_rounds_workspace_idx" ON "document_confirm_rounds" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "document_confirm_rounds_document_idx" ON "document_confirm_rounds" USING btree ("document_id","created_at");--> statement-breakpoint
CREATE INDEX "document_confirm_rounds_asked_by_idx" ON "document_confirm_rounds" USING btree ("asked_by");--> statement-breakpoint
CREATE UNIQUE INDEX "document_confirm_rounds_open_key" ON "document_confirm_rounds" USING btree ("document_id") WHERE "document_confirm_rounds"."closed_at" is null;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet', 'document_confirm'));--> statement-breakpoint
ALTER TABLE "document_confirm_rounds" ADD CONSTRAINT "document_confirm_rounds_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "document_confirm_rounds" ADD CONSTRAINT "document_confirm_rounds_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "document_confirm_people" ADD CONSTRAINT "document_confirm_people_round_id_ws_fk" FOREIGN KEY ("workspace_id", "round_id") REFERENCES "document_confirm_rounds" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
