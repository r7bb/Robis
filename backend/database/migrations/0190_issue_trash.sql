CREATE TABLE "trashed_issues" (
	"issue_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"deleted_by" uuid,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"purge_after" timestamp with time zone NOT NULL,
	"file_bytes" bigint DEFAULT 0 NOT NULL,
	"snapshot" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trashed_issues" ADD CONSTRAINT "trashed_issues_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trashed_issues" ADD CONSTRAINT "trashed_issues_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trashed_issues" ADD CONSTRAINT "trashed_issues_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trashed_issues_workspace_deleted_idx" ON "trashed_issues" USING btree ("workspace_id","deleted_at");--> statement-breakpoint
CREATE INDEX "trashed_issues_purge_idx" ON "trashed_issues" USING btree ("purge_after");