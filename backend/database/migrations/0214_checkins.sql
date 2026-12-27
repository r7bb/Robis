CREATE TABLE "checkin_ratings" (
	"round_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"rater_id" uuid NOT NULL,
	"ratee_id" uuid NOT NULL,
	"answer" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkin_ratings_round_id_rater_id_ratee_id_pk" PRIMARY KEY("round_id","rater_id","ratee_id"),
	CONSTRAINT "checkin_ratings_answer" CHECK ("checkin_ratings"."answer" in ('yes', 'partly', 'no')),
	CONSTRAINT "checkin_ratings_not_self" CHECK ("checkin_ratings"."rater_id" <> "checkin_ratings"."ratee_id"),
	CONSTRAINT "checkin_ratings_note_length" CHECK ("checkin_ratings"."note" is null or char_length("checkin_ratings"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "checkin_responses" (
	"round_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"did" text DEFAULT '' NOT NULL,
	"blocked_by" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkin_responses_round_id_user_id_pk" PRIMARY KEY("round_id","user_id"),
	CONSTRAINT "checkin_responses_did_length" CHECK (char_length("checkin_responses"."did") <= 4000),
	CONSTRAINT "checkin_responses_blocked_length" CHECK (char_length("checkin_responses"."blocked_by") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "checkin_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"opens_on" date NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkin_rounds_closes_after_opens" CHECK ("checkin_rounds"."closes_at" > "checkin_rounds"."opens_at")
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "checkin_every_weeks" smallint;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "checkin_weekday" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "checkin_time_zone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "checkin_since" date;--> statement-breakpoint
ALTER TABLE "checkin_ratings" ADD CONSTRAINT "checkin_ratings_round_id_checkin_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."checkin_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_ratings" ADD CONSTRAINT "checkin_ratings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_ratings" ADD CONSTRAINT "checkin_ratings_rater_id_users_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_ratings" ADD CONSTRAINT "checkin_ratings_ratee_id_users_id_fk" FOREIGN KEY ("ratee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_responses" ADD CONSTRAINT "checkin_responses_round_id_checkin_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."checkin_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_responses" ADD CONSTRAINT "checkin_responses_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_responses" ADD CONSTRAINT "checkin_responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_rounds" ADD CONSTRAINT "checkin_rounds_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkin_ratings_ratee_idx" ON "checkin_ratings" USING btree ("ratee_id","round_id");--> statement-breakpoint
CREATE INDEX "checkin_ratings_rater_idx" ON "checkin_ratings" USING btree ("rater_id");--> statement-breakpoint
CREATE INDEX "checkin_ratings_workspace_idx" ON "checkin_ratings" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "checkin_responses_user_idx" ON "checkin_responses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "checkin_responses_workspace_idx" ON "checkin_responses" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "checkin_rounds_workspace_day_key" ON "checkin_rounds" USING btree ("workspace_id","opens_on");--> statement-breakpoint
CREATE INDEX "checkin_rounds_workspace_opens_idx" ON "checkin_rounds" USING btree ("workspace_id","opens_at");--> statement-breakpoint
CREATE INDEX "checkin_rounds_open_idx" ON "checkin_rounds" USING btree ("closes_at") WHERE "checkin_rounds"."closed_at" is null;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open'));--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_checkin_every_weeks" CHECK ("workspaces"."checkin_every_weeks" is null or "workspaces"."checkin_every_weeks" between 1 and 12);--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_checkin_weekday" CHECK ("workspaces"."checkin_weekday" between 0 and 6);