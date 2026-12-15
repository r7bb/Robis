CREATE TABLE "project_update_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"week_ends_on" date NOT NULL,
	"health" text NOT NULL,
	"reason" text NOT NULL,
	"body" text NOT NULL,
	"counts" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"prepared_by" uuid,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"update_id" uuid
);
--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_update_id_project_updates_id_fk" FOREIGN KEY ("update_id") REFERENCES "public"."project_updates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_update_drafts_one_pending_key" ON "project_update_drafts" USING btree ("project_id") WHERE "project_update_drafts"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "project_update_drafts_project_prepared_idx" ON "project_update_drafts" USING btree ("project_id","prepared_at");--> statement-breakpoint
CREATE INDEX "project_update_drafts_update_idx" ON "project_update_drafts" USING btree ("update_id");