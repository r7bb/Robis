CREATE TABLE "board_dependencies" (
	"workspace_id" uuid NOT NULL,
	"blocker_project_id" uuid NOT NULL,
	"blocked_project_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_dependencies_blocker_project_id_blocked_project_id_pk" PRIMARY KEY("blocker_project_id","blocked_project_id"),
	CONSTRAINT "board_dependencies_not_self" CHECK ("board_dependencies"."blocker_project_id" <> "board_dependencies"."blocked_project_id")
);
--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_blocker_project_id_projects_id_fk" FOREIGN KEY ("blocker_project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_blocked_project_id_projects_id_fk" FOREIGN KEY ("blocked_project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_dependencies_blocked_idx" ON "board_dependencies" USING btree ("blocked_project_id");--> statement-breakpoint
CREATE INDEX "board_dependencies_workspace_idx" ON "board_dependencies" USING btree ("workspace_id");