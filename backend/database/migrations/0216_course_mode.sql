CREATE TABLE "course_consents" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"answer" text NOT NULL,
	"version" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_consents_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id"),
	CONSTRAINT "course_consents_answer" CHECK ("course_consents"."answer" in ('yes', 'no')),
	CONSTRAINT "course_consents_version_length" CHECK (char_length("course_consents"."version") between 1 and 32)
);
--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "observer_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "course_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "course_consents" ADD CONSTRAINT "course_consents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_consents" ADD CONSTRAINT "course_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_consents_user_idx" ON "course_consents" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_observer_guest" CHECK ("workspace_members"."observer_since" is null or "workspace_members"."role" = 'GUEST');