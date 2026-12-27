-- Waiting chat links from before had no code and could never be confirmed;
-- clearing them lets the NOT NULL code_hash column be added.
DELETE FROM "chat_link_requests";--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD COLUMN "team_id" text;--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD COLUMN "handle" text;--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD COLUMN "code_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD CONSTRAINT "chat_bridges_team_len" CHECK (char_length("chat_bridges"."team_id") between 1 and 32);--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD CONSTRAINT "chat_link_requests_handle_len" CHECK (char_length("chat_link_requests"."handle") between 1 and 80);--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD CONSTRAINT "chat_link_requests_attempts" CHECK ("chat_link_requests"."attempts" between 0 and 5);