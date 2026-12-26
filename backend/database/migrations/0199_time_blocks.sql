CREATE TABLE "time_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_blocks_order" CHECK ("time_blocks"."ends_at" > "time_blocks"."starts_at"),
	CONSTRAINT "time_blocks_length_max" CHECK ("time_blocks"."ends_at" - "time_blocks"."starts_at" <= interval '12 hours')
);
--> statement-breakpoint
ALTER TABLE "calendar_feeds" ADD COLUMN "planned_time" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_blocks_person_idx" ON "time_blocks" USING btree ("workspace_id","user_id","starts_at");--> statement-breakpoint
CREATE INDEX "time_blocks_user_idx" ON "time_blocks" USING btree ("user_id","starts_at");--> statement-breakpoint
CREATE INDEX "time_blocks_issue_idx" ON "time_blocks" USING btree ("issue_id");