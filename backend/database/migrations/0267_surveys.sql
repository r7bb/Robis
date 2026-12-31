CREATE TABLE "survey_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"rating" smallint,
	"text" text,
	CONSTRAINT "survey_answers_matches_kind" CHECK (("survey_answers"."kind" = 'rating' and "survey_answers"."rating" between 1 and 5 and "survey_answers"."text" is null) or ("survey_answers"."kind" = 'text' and "survey_answers"."rating" is null and char_length("survey_answers"."text") between 1 and 2000))
);
--> statement-breakpoint
CREATE TABLE "survey_people" (
	"survey_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"answered_on" date,
	CONSTRAINT "survey_people_survey_id_user_id_pk" PRIMARY KEY("survey_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "survey_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"kind" text NOT NULL,
	"prompt" text NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	CONSTRAINT "survey_questions_survey_id_kind_key" UNIQUE("survey_id","id","kind"),
	CONSTRAINT "survey_questions_position_range" CHECK ("survey_questions"."position" between 0 and 19),
	CONSTRAINT "survey_questions_kind_known" CHECK ("survey_questions"."kind" in ('rating', 'text')),
	CONSTRAINT "survey_questions_prompt_length" CHECK (char_length("survey_questions"."prompt") between 1 and 300)
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"intro" text,
	"audience" text NOT NULL,
	"closes_on" date NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"answered" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"last_reminded_at" timestamp with time zone,
	CONSTRAINT "surveys_title_length" CHECK (char_length("surveys"."title") between 1 and 200),
	CONSTRAINT "surveys_intro_length" CHECK ("surveys"."intro" is null or char_length("surveys"."intro") between 1 and 2000),
	CONSTRAINT "surveys_audience_known" CHECK ("surveys"."audience" in ('everyone', 'voting_seats', 'chosen')),
	CONSTRAINT "surveys_state_known" CHECK ("surveys"."state" in ('open', 'closed')),
	CONSTRAINT "surveys_closed_at" CHECK (("surveys"."state" = 'closed') = ("surveys"."closed_at" is not null)),
	CONSTRAINT "surveys_answered_count" CHECK ("surveys"."answered" >= 0)
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_question_id_survey_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."survey_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_question_kind_fk" FOREIGN KEY ("survey_id","question_id","kind") REFERENCES "public"."survey_questions"("survey_id","id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_people" ADD CONSTRAINT "survey_people_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_people" ADD CONSTRAINT "survey_people_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_people" ADD CONSTRAINT "survey_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "survey_answers_question_idx" ON "survey_answers" USING btree ("survey_id","question_id");--> statement-breakpoint
CREATE INDEX "survey_answers_workspace_idx" ON "survey_answers" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "survey_people_workspace_idx" ON "survey_people" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "survey_people_user_idx" ON "survey_people" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_questions_position_key" ON "survey_questions" USING btree ("survey_id","position");--> statement-breakpoint
CREATE INDEX "survey_questions_workspace_idx" ON "survey_questions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "surveys_workspace_state_idx" ON "surveys" USING btree ("workspace_id","state","closes_on");--> statement-breakpoint
CREATE INDEX "surveys_created_by_idx" ON "surveys" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet', 'document_confirm', 'risk', 'survey'));--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_survey_id_ws_fk" FOREIGN KEY ("workspace_id", "survey_id") REFERENCES "surveys" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "survey_people" ADD CONSTRAINT "survey_people_survey_id_ws_fk" FOREIGN KEY ("workspace_id", "survey_id") REFERENCES "surveys" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_survey_id_ws_fk" FOREIGN KEY ("workspace_id", "survey_id") REFERENCES "surveys" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_question_id_ws_fk" FOREIGN KEY ("workspace_id", "question_id") REFERENCES "survey_questions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
