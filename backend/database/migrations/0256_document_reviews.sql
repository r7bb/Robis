ALTER TABLE "documents" ADD COLUMN "review_months" smallint;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "review_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_review_cycle" CHECK (("documents"."review_months" is null and "documents"."review_from" is null) or ("documents"."review_months" between 1 and 24 and "documents"."review_from" is not null));