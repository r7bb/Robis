ALTER TABLE "checkin_responses" ADD COLUMN "self_answer" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "checkin_practised_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "checkin_responses" ADD CONSTRAINT "checkin_responses_self_answer" CHECK ("checkin_responses"."self_answer" is null or "checkin_responses"."self_answer" in ('yes', 'partly', 'no'));