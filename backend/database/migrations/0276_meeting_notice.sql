ALTER TABLE "meetings" ADD COLUMN "notice_given_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Meetings made before this were given notice when they were made, as far as Robis knows.
UPDATE "meetings" SET "notice_given_at" = "created_at";--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "meeting_notice_days" smallint;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_meeting_notice_days" CHECK ("workspaces"."meeting_notice_days" is null or "workspaces"."meeting_notice_days" between 1 and 60);
