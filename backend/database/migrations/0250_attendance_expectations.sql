CREATE TABLE "attendance_expectations" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"percent" smallint NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_expectations_percent" CHECK ("attendance_expectations"."percent" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "attendance_expectations" ADD CONSTRAINT "attendance_expectations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_expectations" ADD CONSTRAINT "attendance_expectations_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_expectations_updated_by_idx" ON "attendance_expectations" USING btree ("updated_by");