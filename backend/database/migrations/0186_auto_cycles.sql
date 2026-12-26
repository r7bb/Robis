ALTER TABLE "projects" ADD COLUMN "cycle_weeks" smallint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycle_cooldown_days" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycle_starts_on" date;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycles_ahead" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycle_auto_rollover" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycle_time_zone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycles_auto_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cycle_weeks_range" CHECK ("projects"."cycle_weeks" between 1 and 8);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cycle_cooldown_range" CHECK ("projects"."cycle_cooldown_days" between 0 and 14);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cycles_ahead_range" CHECK ("projects"."cycles_ahead" between 1 and 6);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cycle_starts_set" CHECK ("projects"."cycle_weeks" is null or ("projects"."cycle_starts_on" is not null and "projects"."cycles_auto_since" is not null));