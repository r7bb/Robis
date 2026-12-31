CREATE TABLE "time_poll_answers" (
	"poll_id" uuid NOT NULL,
	"option_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"answer" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_poll_answers_option_id_user_id_pk" PRIMARY KEY("option_id","user_id"),
	CONSTRAINT "time_poll_answers_answer" CHECK ("time_poll_answers"."answer" in ('yes', 'maybe', 'no'))
);
--> statement-breakpoint
CREATE TABLE "time_poll_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"poll_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"position" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "time_poll_people" (
	"poll_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "time_poll_people_poll_id_user_id_pk" PRIMARY KEY("poll_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "time_polls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"duration_minutes" integer NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"meeting_id" uuid,
	CONSTRAINT "time_polls_title_length" CHECK (char_length("time_polls"."title") between 1 and 200),
	CONSTRAINT "time_polls_note_length" CHECK (char_length("time_polls"."note") between 1 and 1000),
	CONSTRAINT "time_polls_duration" CHECK ("time_polls"."duration_minutes" between 15 and 1440),
	CONSTRAINT "time_polls_meeting_closed" CHECK ("time_polls"."meeting_id" is null or "time_polls"."closed_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_poll_id_time_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."time_polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_option_id_time_poll_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."time_poll_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_person_fk" FOREIGN KEY ("poll_id","user_id") REFERENCES "public"."time_poll_people"("poll_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_options" ADD CONSTRAINT "time_poll_options_poll_id_time_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."time_polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_options" ADD CONSTRAINT "time_poll_options_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_people" ADD CONSTRAINT "time_poll_people_poll_id_time_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."time_polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_people" ADD CONSTRAINT "time_poll_people_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_poll_people" ADD CONSTRAINT "time_poll_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_polls" ADD CONSTRAINT "time_polls_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_polls" ADD CONSTRAINT "time_polls_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_polls" ADD CONSTRAINT "time_polls_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_poll_answers_poll_user_idx" ON "time_poll_answers" USING btree ("poll_id","user_id");--> statement-breakpoint
CREATE INDEX "time_poll_answers_workspace_idx" ON "time_poll_answers" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "time_poll_answers_user_idx" ON "time_poll_answers" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "time_poll_options_poll_starts_key" ON "time_poll_options" USING btree ("poll_id","starts_at");--> statement-breakpoint
CREATE INDEX "time_poll_options_workspace_idx" ON "time_poll_options" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "time_poll_people_workspace_idx" ON "time_poll_people" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "time_poll_people_user_idx" ON "time_poll_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "time_polls_workspace_idx" ON "time_polls" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "time_polls_created_by_idx" ON "time_polls" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "time_polls_meeting_idx" ON "time_polls" USING btree ("meeting_id");--> statement-breakpoint
ALTER TABLE "time_polls" ADD CONSTRAINT "time_polls_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "time_poll_options" ADD CONSTRAINT "time_poll_options_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "time_poll_options" ADD CONSTRAINT "time_poll_options_poll_id_id_key" UNIQUE ("poll_id", "id");--> statement-breakpoint
ALTER TABLE "time_polls" ADD CONSTRAINT "time_polls_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "time_poll_options" ADD CONSTRAINT "time_poll_options_poll_id_ws_fk" FOREIGN KEY ("workspace_id", "poll_id") REFERENCES "time_polls" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "time_poll_people" ADD CONSTRAINT "time_poll_people_poll_id_ws_fk" FOREIGN KEY ("workspace_id", "poll_id") REFERENCES "time_polls" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_poll_id_ws_fk" FOREIGN KEY ("workspace_id", "poll_id") REFERENCES "time_polls" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_option_id_ws_fk" FOREIGN KEY ("workspace_id", "option_id") REFERENCES "time_poll_options" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "time_poll_answers" ADD CONSTRAINT "time_poll_answers_option_in_poll_fk" FOREIGN KEY ("poll_id", "option_id") REFERENCES "time_poll_options" ("poll_id", "id") DEFERRABLE INITIALLY DEFERRED;
