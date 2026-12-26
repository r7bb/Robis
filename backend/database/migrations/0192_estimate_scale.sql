ALTER TABLE "issues" ADD COLUMN "estimate_points" smallint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "estimate_scale" text DEFAULT 'time' NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_estimate_points" CHECK ("issues"."estimate_points" is null or "issues"."estimate_points" in (1, 2, 3, 5, 8, 13));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_estimate_scale" CHECK ("projects"."estimate_scale" in ('time', 'points', 'sizes'));