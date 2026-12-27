CREATE TABLE "board_email_inboxes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"token" text NOT NULL,
	"local_part" text NOT NULL,
	"secret" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_email_inboxes_local_part_shape" CHECK ("board_email_inboxes"."local_part" ~ '^[a-z0-9-]{1,64}$')
);
--> statement-breakpoint
CREATE TABLE "email_in_messages" (
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"message_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_in_messages_project_id_message_key_pk" PRIMARY KEY("project_id","message_key"),
	CONSTRAINT "email_in_messages_key_shape" CHECK ("email_in_messages"."message_key" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "email_in_domain" text;--> statement-breakpoint
ALTER TABLE "board_email_inboxes" ADD CONSTRAINT "board_email_inboxes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_email_inboxes" ADD CONSTRAINT "board_email_inboxes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_email_inboxes" ADD CONSTRAINT "board_email_inboxes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_in_messages" ADD CONSTRAINT "email_in_messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_in_messages" ADD CONSTRAINT "email_in_messages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_in_messages" ADD CONSTRAINT "email_in_messages_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_email_inboxes_project_key" ON "board_email_inboxes" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "board_email_inboxes_token_key" ON "board_email_inboxes" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "board_email_inboxes_local_part_key" ON "board_email_inboxes" USING btree ("workspace_id","local_part");--> statement-breakpoint
CREATE INDEX "board_email_inboxes_workspace_idx" ON "board_email_inboxes" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "email_in_messages_issue_idx" ON "email_in_messages" USING btree ("issue_id");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_email_in_domain_length" CHECK ("workspaces"."email_in_domain" is null or char_length("workspaces"."email_in_domain") between 3 and 253);