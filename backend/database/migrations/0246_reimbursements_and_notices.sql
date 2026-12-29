CREATE TABLE "reimbursement_approvers" (
	"workspace_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"seat_id" uuid NOT NULL,
	CONSTRAINT "reimbursement_approvers_workspace_id_position_pk" PRIMARY KEY("workspace_id","position"),
	CONSTRAINT "reimbursement_approvers_position" CHECK ("reimbursement_approvers"."position" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "reimbursement_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"uploader_id" uuid,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reimbursement_receipts_kind" CHECK (case when "reimbursement_receipts"."content_type" like 'image/%'
        then "reimbursement_receipts"."name" is null and "reimbursement_receipts"."width" is not null and "reimbursement_receipts"."height" is not null
        else "reimbursement_receipts"."content_type" = 'application/pdf' and "reimbursement_receipts"."name" is not null
          and "reimbursement_receipts"."width" is null and "reimbursement_receipts"."height" is null end)
);
--> statement-breakpoint
CREATE TABLE "reimbursement_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"requester_id" uuid,
	"purpose" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"spent_on" date NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"round" smallint DEFAULT 0 NOT NULL,
	"step" smallint,
	"waiting_since" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"paid_on" date,
	"paid_by" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reimbursement_requests_purpose_length" CHECK (char_length("reimbursement_requests"."purpose") between 1 and 200),
	CONSTRAINT "reimbursement_requests_amount" CHECK ("reimbursement_requests"."amount_minor" between 1 and 10000000),
	CONSTRAINT "reimbursement_requests_currency_known" CHECK ("reimbursement_requests"."currency" in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN')),
	CONSTRAINT "reimbursement_requests_state_known" CHECK ("reimbursement_requests"."state" in ('draft', 'submitted', 'sent_back', 'approved', 'paid', 'withdrawn')),
	CONSTRAINT "reimbursement_requests_step" CHECK (("reimbursement_requests"."state" = 'submitted') = ("reimbursement_requests"."step" is not null) and "reimbursement_requests"."round" >= 0
        and ("reimbursement_requests"."state" = 'draft' or "reimbursement_requests"."round" > 0)),
	CONSTRAINT "reimbursement_requests_paid" CHECK (("reimbursement_requests"."state" = 'paid') = ("reimbursement_requests"."paid_on" is not null)),
	CONSTRAINT "reimbursement_requests_approved" CHECK ("reimbursement_requests"."state" not in ('approved', 'paid') or "reimbursement_requests"."approved_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "reimbursement_settings" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"currency" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reimbursement_settings_currency_known" CHECK ("reimbursement_settings"."currency" in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN'))
);
--> statement-breakpoint
CREATE TABLE "reimbursement_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"position" smallint NOT NULL,
	"seat_id" uuid,
	"seat_name" text NOT NULL,
	"decision" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"reason" text,
	CONSTRAINT "reimbursement_steps_decision_known" CHECK ("reimbursement_steps"."decision" is null or "reimbursement_steps"."decision" in ('approved', 'sent_back')),
	CONSTRAINT "reimbursement_steps_decided" CHECK (("reimbursement_steps"."decision" is null) = ("reimbursement_steps"."decided_at" is null)),
	CONSTRAINT "reimbursement_steps_reason" CHECK (("reimbursement_steps"."decision" = 'sent_back') = ("reimbursement_steps"."reason" is not null)
        and ("reimbursement_steps"."reason" is null or char_length("reimbursement_steps"."reason") between 1 and 500)),
	CONSTRAINT "reimbursement_steps_position" CHECK ("reimbursement_steps"."position" between 0 and 4 and "reimbursement_steps"."round" > 0)
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "notice_published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reimbursement_approvers" ADD CONSTRAINT "reimbursement_approvers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_approvers" ADD CONSTRAINT "reimbursement_approvers_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_receipts" ADD CONSTRAINT "reimbursement_receipts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_receipts" ADD CONSTRAINT "reimbursement_receipts_request_id_reimbursement_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."reimbursement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_receipts" ADD CONSTRAINT "reimbursement_receipts_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_settings" ADD CONSTRAINT "reimbursement_settings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_settings" ADD CONSTRAINT "reimbursement_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_request_id_reimbursement_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."reimbursement_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reimbursement_approvers_seat_key" ON "reimbursement_approvers" USING btree ("workspace_id","seat_id");--> statement-breakpoint
CREATE INDEX "reimbursement_approvers_seat_idx" ON "reimbursement_approvers" USING btree ("seat_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reimbursement_receipts_storage_key_key" ON "reimbursement_receipts" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "reimbursement_receipts_request_idx" ON "reimbursement_receipts" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "reimbursement_receipts_workspace_idx" ON "reimbursement_receipts" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "reimbursement_receipts_uploader_idx" ON "reimbursement_receipts" USING btree ("uploader_id");--> statement-breakpoint
CREATE INDEX "reimbursement_requests_workspace_idx" ON "reimbursement_requests" USING btree ("workspace_id","state","spent_on");--> statement-breakpoint
CREATE INDEX "reimbursement_requests_requester_idx" ON "reimbursement_requests" USING btree ("requester_id");--> statement-breakpoint
CREATE INDEX "reimbursement_requests_paid_by_idx" ON "reimbursement_requests" USING btree ("paid_by");--> statement-breakpoint
CREATE INDEX "reimbursement_settings_updated_by_idx" ON "reimbursement_settings" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX "reimbursement_steps_request_key" ON "reimbursement_steps" USING btree ("request_id","round","position");--> statement-breakpoint
CREATE INDEX "reimbursement_steps_workspace_idx" ON "reimbursement_steps" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "reimbursement_steps_seat_idx" ON "reimbursement_steps" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "reimbursement_steps_decided_by_idx" ON "reimbursement_steps" USING btree ("decided_by");--> statement-breakpoint
CREATE INDEX "meetings_workspace_notice_idx" ON "meetings" USING btree ("workspace_id","last_starts_at") WHERE "meetings"."notice_published_at" is not null;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement'));--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "reimbursement_approvers" ADD CONSTRAINT "reimbursement_approvers_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "reimbursement_receipts" ADD CONSTRAINT "reimbursement_receipts_request_id_ws_fk" FOREIGN KEY ("workspace_id", "request_id") REFERENCES "reimbursement_requests" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_request_id_ws_fk" FOREIGN KEY ("workspace_id", "request_id") REFERENCES "reimbursement_requests" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "reimbursement_steps" ADD CONSTRAINT "reimbursement_steps_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
