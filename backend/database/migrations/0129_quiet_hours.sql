ALTER TABLE "users" ADD COLUMN "quiet_from" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "quiet_until" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "quiet_zone" text;