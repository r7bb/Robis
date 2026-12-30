CREATE TABLE "budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"planned_minor" integer NOT NULL,
	"dues_period_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_lines_name_length" CHECK (char_length("budget_lines"."name") between 1 and 80),
	CONSTRAINT "budget_lines_position" CHECK ("budget_lines"."position" between 0 and 39),
	CONSTRAINT "budget_lines_planned" CHECK ("budget_lines"."planned_minor" between 0 and 100000000),
	CONSTRAINT "budget_lines_kind_known" CHECK ("budget_lines"."kind" in ('spending', 'income')),
	CONSTRAINT "budget_lines_dues_income" CHECK ("budget_lines"."dues_period_id" is null or "budget_lines"."kind" = 'income')
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"currency" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "budgets_name_length" CHECK (char_length("budgets"."name") between 1 and 80),
	CONSTRAINT "budgets_dates" CHECK ("budgets"."ends_on" >= "budgets"."starts_on" and "budgets"."ends_on" < "budgets"."starts_on" + interval '1 year'),
	CONSTRAINT "budgets_currency_known" CHECK ("budgets"."currency" in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN'))
);
--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD COLUMN "budget_line_id" uuid;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_dues_period_id_dues_periods_id_fk" FOREIGN KEY ("dues_period_id") REFERENCES "public"."dues_periods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_lines_budget_idx" ON "budget_lines" USING btree ("budget_id","position");--> statement-breakpoint
CREATE INDEX "budget_lines_workspace_idx" ON "budget_lines" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "budget_lines_dues_period_idx" ON "budget_lines" USING btree ("dues_period_id");--> statement-breakpoint
CREATE INDEX "budgets_workspace_idx" ON "budgets" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "budgets_created_by_idx" ON "budgets" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_budget_line_id_budget_lines_id_fk" FOREIGN KEY ("budget_line_id") REFERENCES "public"."budget_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reimbursement_requests_budget_line_idx" ON "reimbursement_requests" USING btree ("budget_line_id");--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budget_id_ws_fk" FOREIGN KEY ("workspace_id", "budget_id") REFERENCES "budgets" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_dues_period_id_ws_fk" FOREIGN KEY ("workspace_id", "dues_period_id") REFERENCES "dues_periods" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "reimbursement_requests" ADD CONSTRAINT "reimbursement_requests_budget_line_id_ws_fk" FOREIGN KEY ("workspace_id", "budget_line_id") REFERENCES "budget_lines" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
