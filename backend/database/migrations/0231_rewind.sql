CREATE TABLE "board_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"day" date NOT NULL,
	"payload" jsonb NOT NULL,
	"built_from_seq" bigint NOT NULL,
	"built_from_hash" text NOT NULL,
	"key_id" text NOT NULL,
	"mac" text NOT NULL,
	"built_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board_snapshots" ADD CONSTRAINT "board_snapshots_board_id_projects_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_snapshots" ADD CONSTRAINT "board_snapshots_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_snapshots_board_day_key" ON "board_snapshots" USING btree ("board_id","day");--> statement-breakpoint
CREATE INDEX "board_snapshots_workspace_board_seq_idx" ON "board_snapshots" USING btree ("workspace_id","board_id","built_from_seq");--> statement-breakpoint
ALTER TABLE "board_snapshots" ADD CONSTRAINT "board_snapshots_board_id_ws_fk" FOREIGN KEY ("workspace_id", "board_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
