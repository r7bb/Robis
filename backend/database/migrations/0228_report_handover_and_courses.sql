CREATE TABLE "course_instructor_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"email" text NOT NULL,
	"invited_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_instructor_invitations_email_length" CHECK (char_length("course_instructor_invitations"."email") between 3 and 254)
);
--> statement-breakpoint
CREATE TABLE "course_instructors" (
	"course_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'instructor' NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_instructors_course_id_user_id_pk" PRIMARY KEY("course_id","user_id"),
	CONSTRAINT "course_instructors_role_known" CHECK ("course_instructors"."role" in ('owner', 'instructor'))
);
--> statement-breakpoint
CREATE TABLE "course_invite_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid,
	"sender_id" uuid NOT NULL,
	"recipient" text NOT NULL,
	"mail_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_invite_sends_recipient_shape" CHECK ("course_invite_sends"."recipient" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "course_roster" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"line" integer NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"free" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"team" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_roster_name_length" CHECK (char_length("course_roster"."name") between 1 and 120),
	CONSTRAINT "course_roster_email_length" CHECK (char_length("course_roster"."email") between 3 and 254),
	CONSTRAINT "course_roster_skills_max" CHECK (cardinality("course_roster"."skills") <= 12),
	CONSTRAINT "course_roster_team" CHECK ("course_roster"."team" >= 0)
);
--> statement-breakpoint
CREATE TABLE "course_teams" (
	"course_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"state" text DEFAULT 'requested' NOT NULL,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"linked_at" timestamp with time zone,
	"made" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone,
	CONSTRAINT "course_teams_course_id_workspace_id_pk" PRIMARY KEY("course_id","workspace_id"),
	CONSTRAINT "course_teams_state_known" CHECK ("course_teams"."state" in ('requested', 'linked')),
	CONSTRAINT "course_teams_linked_when" CHECK (("course_teams"."state" = 'linked') = ("course_teams"."linked_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"term" text NOT NULL,
	"code" text,
	"form_min" smallint,
	"form_max" smallint,
	"teams_made_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "courses_form_sizes" CHECK (("courses"."form_min" is null) = ("courses"."form_max" is null) and ("courses"."form_min" is null or "courses"."form_min" between 2 and "courses"."form_max")),
	CONSTRAINT "courses_name_length" CHECK (char_length("courses"."name") between 1 and 120),
	CONSTRAINT "courses_term_length" CHECK (char_length("courses"."term") between 1 and 60),
	CONSTRAINT "courses_code_length" CHECK ("courses"."code" is null or char_length("courses"."code") between 1 and 32)
);
--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD COLUMN "course_id" uuid;--> statement-breakpoint
ALTER TABLE "course_instructor_invitations" ADD CONSTRAINT "course_instructor_invitations_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_instructor_invitations" ADD CONSTRAINT "course_instructor_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_instructors" ADD CONSTRAINT "course_instructors_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_instructors" ADD CONSTRAINT "course_instructors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_invite_sends" ADD CONSTRAINT "course_invite_sends_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_invite_sends" ADD CONSTRAINT "course_invite_sends_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_roster" ADD CONSTRAINT "course_roster_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_teams" ADD CONSTRAINT "course_teams_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_teams" ADD CONSTRAINT "course_teams_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_teams" ADD CONSTRAINT "course_teams_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_instructor_invitations_key" ON "course_instructor_invitations" USING btree ("course_id","email");--> statement-breakpoint
CREATE INDEX "course_instructor_invitations_email_idx" ON "course_instructor_invitations" USING btree ("email");--> statement-breakpoint
CREATE INDEX "course_instructor_invitations_invited_by_idx" ON "course_instructor_invitations" USING btree ("invited_by");--> statement-breakpoint
CREATE INDEX "course_instructors_user_idx" ON "course_instructors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "course_invite_sends_sender_idx" ON "course_invite_sends" USING btree ("sender_id","created_at");--> statement-breakpoint
CREATE INDEX "course_invite_sends_recipient_idx" ON "course_invite_sends" USING btree ("recipient","created_at");--> statement-breakpoint
CREATE INDEX "course_invite_sends_mail_on_idx" ON "course_invite_sends" USING btree ("mail_on");--> statement-breakpoint
CREATE INDEX "course_invite_sends_course_idx" ON "course_invite_sends" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "course_roster_course_idx" ON "course_roster" USING btree ("course_id","team","line");--> statement-breakpoint
CREATE UNIQUE INDEX "course_roster_course_email_key" ON "course_roster" USING btree ("course_id","email");--> statement-breakpoint
CREATE INDEX "course_teams_requested_by_idx" ON "course_teams" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "course_teams_workspace_idx" ON "course_teams" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "course_teams_one_course" ON "course_teams" USING btree ("workspace_id") WHERE state = 'linked';--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decisions_workspace_owner_idx" ON "decisions" USING btree ("workspace_id","owner_id");--> statement-breakpoint
CREATE INDEX "meetings_workspace_organizer_idx" ON "meetings" USING btree ("workspace_id","organizer_id");--> statement-breakpoint
CREATE INDEX "workspace_invitations_course_idx" ON "workspace_invitations" USING btree ("course_id");