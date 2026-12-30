CREATE TABLE "dues_marks" (
	"workspace_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"marked_by" uuid,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dues_marks_period_id_member_id_pk" PRIMARY KEY("period_id","member_id"),
	CONSTRAINT "dues_marks_status_known" CHECK ("dues_marks"."status" in ('paid', 'waived')),
	CONSTRAINT "dues_marks_note_length" CHECK (char_length("dues_marks"."note") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "dues_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"due_on" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "dues_periods_name_length" CHECK (char_length("dues_periods"."name") between 1 and 80),
	CONSTRAINT "dues_periods_amount" CHECK ("dues_periods"."amount_minor" between 1 and 10000000),
	CONSTRAINT "dues_periods_currency_known" CHECK ("dues_periods"."currency" in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN'))
);
--> statement-breakpoint
ALTER TABLE "dues_marks" ADD CONSTRAINT "dues_marks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues_marks" ADD CONSTRAINT "dues_marks_period_id_dues_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."dues_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues_marks" ADD CONSTRAINT "dues_marks_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues_marks" ADD CONSTRAINT "dues_marks_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues_periods" ADD CONSTRAINT "dues_periods_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dues_periods" ADD CONSTRAINT "dues_periods_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dues_marks_workspace_idx" ON "dues_marks" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "dues_marks_member_idx" ON "dues_marks" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "dues_marks_marked_by_idx" ON "dues_marks" USING btree ("marked_by");--> statement-breakpoint
CREATE INDEX "dues_periods_workspace_idx" ON "dues_periods" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "dues_periods_created_by_idx" ON "dues_periods" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "dues_periods" ADD CONSTRAINT "dues_periods_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "dues_marks" ADD CONSTRAINT "dues_marks_period_id_ws_fk" FOREIGN KEY ("workspace_id", "period_id") REFERENCES "dues_periods" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
