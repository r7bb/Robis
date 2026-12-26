ALTER TABLE "projects" ADD COLUMN "auto_close_after_days" smallint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "auto_close_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_auto_close_days" CHECK ("projects"."auto_close_after_days" in (30, 60, 90, 180));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_auto_close_since_set" CHECK ("projects"."auto_close_after_days" is null or "projects"."auto_close_since" is not null);