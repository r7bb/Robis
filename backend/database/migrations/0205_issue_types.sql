CREATE TABLE "issue_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icon" text NOT NULL,
	"colour" "label_colour" NOT NULL,
	"description" text,
	"position" integer DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"template_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_types_name_length" CHECK (char_length("issue_types"."name") between 1 and 40),
	CONSTRAINT "issue_types_description_length" CHECK ("issue_types"."description" is null or char_length("issue_types"."description") <= 200),
	CONSTRAINT "issue_types_icon" CHECK ("issue_types"."icon" in ('check', 'bug', 'sparkle', 'lightning', 'book', 'wrench', 'flask', 'question', 'shield', 'paintbrush', 'lifebuoy', 'rocket'))
);
--> statement-breakpoint
ALTER TABLE "board_fields" ADD COLUMN "type_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "type_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "issue_type_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_types" ADD CONSTRAINT "issue_types_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_types" ADD CONSTRAINT "issue_types_template_id_issue_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."issue_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_types_workspace_name_key" ON "issue_types" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "issue_types_workspace_position_idx" ON "issue_types" USING btree ("workspace_id","position");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_type_id_issue_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."issue_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_type_idx" ON "issues" USING btree ("type_id") WHERE "issues"."type_id" is not null;