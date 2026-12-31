ALTER TABLE "seats" ADD COLUMN "limit_years" smallint;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_limit_years" CHECK ("seats"."limit_years" is null or "seats"."limit_years" between 1 and 20);
