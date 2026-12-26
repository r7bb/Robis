ALTER TABLE "automation_rules" DROP CONSTRAINT "automation_rules_trigger";--> statement-breakpoint
ALTER TABLE "automation_runs" ALTER COLUMN "event_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "more_actions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "branches" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "schedule" jsonb;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "next_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "hook_token_hash" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "run_key" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "issue_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "branch" integer;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_rules_next_run_idx" ON "automation_rules" USING btree ("next_run_at") WHERE "automation_rules"."enabled" and "automation_rules"."trigger" = 'schedule';--> statement-breakpoint
CREATE UNIQUE INDEX "automation_runs_rule_run_key" ON "automation_runs" USING btree ("rule_id","run_key");--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_schedule" CHECK (("automation_rules"."trigger" = 'schedule') = ("automation_rules"."schedule" is not null));--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_trigger" CHECK ("automation_rules"."trigger" in ('issue.created', 'issue.status_changed', 'issue.label_added', 'issue.customer_request_added', 'document.changed', 'schedule', 'webhook.received'));--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_source" CHECK ("automation_runs"."event_id" is not null or "automation_runs"."run_key" is not null);