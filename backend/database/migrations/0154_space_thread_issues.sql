CREATE TABLE "space_thread_issues" (
	"workspace_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"linked_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_thread_issues_thread_id_issue_id_pk" PRIMARY KEY("thread_id","issue_id")
);
--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_thread_id_space_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."space_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_linked_by_users_id_fk" FOREIGN KEY ("linked_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "space_thread_issues_issue_idx" ON "space_thread_issues" USING btree ("issue_id");