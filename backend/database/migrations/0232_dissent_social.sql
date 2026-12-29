CREATE TABLE "decision_dissents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"author_id" uuid,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decision_dissents_kind_known" CHECK ("decision_dissents"."kind" in ('objection', 'concern')),
	CONSTRAINT "decision_dissents_body_length" CHECK (char_length("decision_dissents"."body") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "social_extras" boolean;--> statement-breakpoint
ALTER TABLE "decision_dissents" ADD CONSTRAINT "decision_dissents_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_dissents" ADD CONSTRAINT "decision_dissents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_dissents" ADD CONSTRAINT "decision_dissents_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_dissents_decision_idx" ON "decision_dissents" USING btree ("decision_id","created_at");--> statement-breakpoint
CREATE INDEX "decision_dissents_workspace_idx" ON "decision_dissents" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "decision_dissents_author_idx" ON "decision_dissents" USING btree ("decision_id","author_id");--> statement-breakpoint
ALTER TABLE "decision_dissents" ADD CONSTRAINT "decision_dissents_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
