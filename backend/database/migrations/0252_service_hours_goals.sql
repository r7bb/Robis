CREATE TABLE "service_hours_goals" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"hours" smallint NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_hours_goals_hours" CHECK ("service_hours_goals"."hours" between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "service_hours_goals" ADD CONSTRAINT "service_hours_goals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_hours_goals" ADD CONSTRAINT "service_hours_goals_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_hours_goals_updated_by_idx" ON "service_hours_goals" USING btree ("updated_by");