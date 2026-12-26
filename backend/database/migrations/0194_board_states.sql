CREATE TABLE "board_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"category" "issue_status" NOT NULL,
	"name" text NOT NULL,
	"colour" "label_colour" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_states_name_length" CHECK (char_length("board_states"."name") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "state_id" uuid;--> statement-breakpoint
ALTER TABLE "board_states" ADD CONSTRAINT "board_states_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_states" ADD CONSTRAINT "board_states_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_states_project_name_key" ON "board_states" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "board_states_project_position_idx" ON "board_states" USING btree ("project_id","category","position");--> statement-breakpoint
CREATE INDEX "board_states_workspace_idx" ON "board_states" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_state_id_board_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."board_states"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_state_idx" ON "issues" USING btree ("state_id") WHERE "issues"."state_id" is not null;--> statement-breakpoint
CREATE FUNCTION issues_state_in_category() RETURNS trigger AS $$
BEGIN
  IF NEW.state_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM board_states s
    WHERE s.id = NEW.state_id
      AND s.project_id = NEW.project_id
      AND s.workspace_id = NEW.workspace_id
      AND s.category = NEW.status
  ) THEN
    NEW.state_id := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER issues_state_in_category
  BEFORE INSERT OR UPDATE OF state_id, status, project_id ON issues
  FOR EACH ROW EXECUTE FUNCTION issues_state_in_category();
