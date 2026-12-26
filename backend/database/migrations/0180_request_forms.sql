CREATE TABLE "request_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"token" text NOT NULL,
	"title" text NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_forms_title_length" CHECK (char_length("request_forms"."title") between 1 and 80),
	CONSTRAINT "request_forms_intro_length" CHECK (char_length("request_forms"."intro") <= 500)
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "request_form_id" uuid;--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "request_forms_project_key" ON "request_forms" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "request_forms_token_key" ON "request_forms" USING btree ("token");--> statement-breakpoint
CREATE INDEX "request_forms_workspace_idx" ON "request_forms" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_request_form_id_request_forms_id_fk" FOREIGN KEY ("request_form_id") REFERENCES "public"."request_forms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_request_form_idx" ON "issues" USING btree ("request_form_id","created_at") WHERE "issues"."request_form_id" is not null;