CREATE TABLE "agent_handoffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"asked_by" uuid,
	"instructions" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"branch" text NOT NULL,
	"summary" text,
	"pull_request_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"picked_up_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_handoffs_status" CHECK ("agent_handoffs"."status" in ('queued', 'picked_up', 'done', 'cancelled')),
	CONSTRAINT "agent_handoffs_instructions_len" CHECK ("agent_handoffs"."instructions" is null or char_length("agent_handoffs"."instructions") <= 4000),
	CONSTRAINT "agent_handoffs_summary_len" CHECK ("agent_handoffs"."summary" is null or char_length("agent_handoffs"."summary") <= 9000),
	CONSTRAINT "agent_handoffs_pull_request_url" CHECK ("agent_handoffs"."pull_request_url" is null or ("agent_handoffs"."pull_request_url" like 'https://%' and char_length("agent_handoffs"."pull_request_url") <= 500)),
	CONSTRAINT "agent_handoffs_branch_len" CHECK (char_length("agent_handoffs"."branch") between 1 and 120),
	CONSTRAINT "agent_handoffs_finished_whole" CHECK (("agent_handoffs"."status" in ('done', 'cancelled')) = ("agent_handoffs"."finished_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_handoffs_one_open_key" ON "agent_handoffs" USING btree ("issue_id") WHERE "agent_handoffs"."status" in ('queued', 'picked_up');--> statement-breakpoint
CREATE INDEX "agent_handoffs_agent_idx" ON "agent_handoffs" USING btree ("agent_id","workspace_id","status","created_at");--> statement-breakpoint
CREATE INDEX "agent_handoffs_issue_idx" ON "agent_handoffs" USING btree ("issue_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_handoffs_workspace_idx" ON "agent_handoffs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "agent_handoffs_asked_by_idx" ON "agent_handoffs" USING btree ("asked_by");