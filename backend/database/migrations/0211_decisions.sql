CREATE TABLE "decision_follows" (
	"decision_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decision_follows_decision_id_user_id_pk" PRIMARY KEY("decision_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "decision_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"chosen" boolean DEFAULT false NOT NULL,
	"reason" text,
	CONSTRAINT "decision_options_label_length" CHECK (char_length("decision_options"."label") between 1 and 200),
	CONSTRAINT "decision_options_reason_length" CHECK (char_length("decision_options"."reason") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "decision_sources" (
	"decision_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"added_by_id" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decision_sources_decision_id_kind_ref_id_pk" PRIMARY KEY("decision_id","kind","ref_id"),
	CONSTRAINT "decision_sources_kind_known" CHECK ("decision_sources"."kind" in ('message', 'thread', 'reply', 'meeting', 'issue', 'document', 'comment'))
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"statement" text NOT NULL,
	"rationale" text,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"owner_id" uuid,
	"proposed_by_id" uuid,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"revisit_on" date,
	"replaces_id" uuid,
	"replace_kind" text,
	"superseded_by_id" uuid,
	"content_hash" text,
	"import_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_vector" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(statement, '')), 'B') || setweight(to_tsvector('english', coalesce(rationale, '')), 'C')) STORED,
	CONSTRAINT "decisions_number_positive" CHECK ("decisions"."number" > 0),
	CONSTRAINT "decisions_status_known" CHECK ("decisions"."status" in ('proposed', 'decided', 'superseded', 'reversed')),
	CONSTRAINT "decisions_confidence_known" CHECK ("decisions"."confidence" in ('low', 'medium', 'high')),
	CONSTRAINT "decisions_replace_kind_known" CHECK ("decisions"."replace_kind" is null or "decisions"."replace_kind" in ('supersede', 'reverse')),
	CONSTRAINT "decisions_replaces_with_kind" CHECK ("decisions"."replaces_id" is null or "decisions"."replace_kind" is not null),
	CONSTRAINT "decisions_not_self" CHECK ("decisions"."replaces_id" is distinct from "decisions"."id"),
	CONSTRAINT "decisions_decided_has_hash" CHECK ("decisions"."status" = 'proposed' or ("decisions"."decided_at" is not null and "decisions"."content_hash" is not null)),
	CONSTRAINT "decisions_title_length" CHECK (char_length("decisions"."title") between 1 and 120),
	CONSTRAINT "decisions_statement_length" CHECK (char_length("decisions"."statement") between 1 and 2000),
	CONSTRAINT "decisions_rationale_length" CHECK (char_length("decisions"."rationale") <= 5000)
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "decision_follows" ADD CONSTRAINT "decision_follows_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_follows" ADD CONSTRAINT "decision_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_follows" ADD CONSTRAINT "decision_follows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_sources" ADD CONSTRAINT "decision_sources_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_sources" ADD CONSTRAINT "decision_sources_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_sources" ADD CONSTRAINT "decision_sources_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_proposed_by_id_users_id_fk" FOREIGN KEY ("proposed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_replaces_id_decisions_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."decisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_superseded_by_id_decisions_id_fk" FOREIGN KEY ("superseded_by_id") REFERENCES "public"."decisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_follows_user_idx" ON "decision_follows" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "decision_options_position_key" ON "decision_options" USING btree ("decision_id","position");--> statement-breakpoint
CREATE INDEX "decision_sources_ref_idx" ON "decision_sources" USING btree ("workspace_id","kind","ref_id");--> statement-breakpoint
CREATE UNIQUE INDEX "decisions_workspace_number_key" ON "decisions" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "decisions_workspace_import_key" ON "decisions" USING btree ("workspace_id","import_key") WHERE "decisions"."import_key" is not null;--> statement-breakpoint
CREATE INDEX "decisions_workspace_status_idx" ON "decisions" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "decisions_owner_revisit_idx" ON "decisions" USING btree ("owner_id","revisit_on") WHERE "decisions"."revisit_on" is not null;--> statement-breakpoint
CREATE INDEX "decisions_replaces_idx" ON "decisions" USING btree ("replaces_id") WHERE "decisions"."replaces_id" is not null;--> statement-breakpoint
CREATE INDEX "decisions_search_idx" ON "decisions" USING gin ("search_vector");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced'));