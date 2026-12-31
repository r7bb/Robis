CREATE TABLE "risk_issues" (
	"risk_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"linked_by" uuid,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_issues_risk_id_issue_id_pk" PRIMARY KEY("risk_id","issue_id")
);
--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_risk_id_risks_id_fk" FOREIGN KEY ("risk_id") REFERENCES "public"."risks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_linked_by_users_id_fk" FOREIGN KEY ("linked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "risk_issues_issue_idx" ON "risk_issues" USING btree ("issue_id");--> statement-breakpoint
ALTER TABLE "risks" ADD CONSTRAINT "risks_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_risk_id_ws_fk" FOREIGN KEY ("workspace_id", "risk_id") REFERENCES "risks" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "risk_issues" ADD CONSTRAINT "risk_issues_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
