CREATE TABLE "board_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"description" text,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"number_min" double precision,
	"number_max" double precision,
	"required" boolean DEFAULT false NOT NULL,
	"on_card" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_fields_name_length" CHECK (char_length("board_fields"."name") between 1 and 40),
	CONSTRAINT "board_fields_description_length" CHECK ("board_fields"."description" is null or char_length("board_fields"."description") <= 200),
	CONSTRAINT "board_fields_kind" CHECK ("board_fields"."kind" in ('text', 'number', 'select', 'multi_select', 'date', 'person', 'checkbox', 'url')),
	CONSTRAINT "board_fields_options_array" CHECK (jsonb_typeof("board_fields"."options") = 'array'),
	CONSTRAINT "board_fields_bounds" CHECK ("board_fields"."number_min" is null or "board_fields"."number_max" is null or "board_fields"."number_min" <= "board_fields"."number_max")
);
--> statement-breakpoint
CREATE TABLE "issue_field_values" (
	"workspace_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_field_values_issue_id_field_id_pk" PRIMARY KEY("issue_id","field_id"),
	CONSTRAINT "issue_field_values_not_null" CHECK (jsonb_typeof("issue_field_values"."value") <> 'null')
);
--> statement-breakpoint
ALTER TABLE "board_fields" ADD CONSTRAINT "board_fields_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_fields" ADD CONSTRAINT "board_fields_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_field_id_board_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."board_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_fields_project_name_key" ON "board_fields" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "board_fields_project_position_idx" ON "board_fields" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "board_fields_workspace_idx" ON "board_fields" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "issue_field_values_field_idx" ON "issue_field_values" USING btree ("field_id");--> statement-breakpoint
CREATE INDEX "issue_field_values_workspace_idx" ON "issue_field_values" USING btree ("workspace_id");