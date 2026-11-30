ALTER TABLE "issues" ADD COLUMN "triage_entered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "triage_snoozed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "duplicate_of_id" uuid;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "triage_declined_reason" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "triage_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_duplicate_of_id_issues_id_fk" FOREIGN KEY ("duplicate_of_id") REFERENCES "public"."issues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_project_triage_idx" ON "issues" USING btree ("project_id","triage_entered_at") WHERE "issues"."triage_entered_at" is not null;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_duplicate_not_self" CHECK ("issues"."duplicate_of_id" <> "issues"."id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_triage_reason_length" CHECK (char_length("issues"."triage_declined_reason") <= 280);--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_triage_unplanned" CHECK ("issues"."triage_entered_at" is null or ("issues"."assignee_id" is null and "issues"."cycle_id" is null and "issues"."release_id" is null));