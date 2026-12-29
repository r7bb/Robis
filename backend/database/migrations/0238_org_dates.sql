CREATE TABLE "org_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"rule_kind" text NOT NULL,
	"month" smallint NOT NULL,
	"day" smallint,
	"weekday" smallint,
	"nth" smallint,
	"lead_days" smallint DEFAULT 0 NOT NULL,
	"seat_id" uuid,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "org_dates_name_length" CHECK (char_length("org_dates"."name") between 1 and 120),
	CONSTRAINT "org_dates_notes_length" CHECK (char_length("org_dates"."notes") <= 1000),
	CONSTRAINT "org_dates_lead_days" CHECK ("org_dates"."lead_days" between 0 and 60),
	CONSTRAINT "org_dates_month" CHECK ("org_dates"."month" between 1 and 12),
	CONSTRAINT "org_dates_rule" CHECK (("org_dates"."rule_kind" = 'fixed' and "org_dates"."day" between 1 and 31 and "org_dates"."weekday" is null and "org_dates"."nth" is null)
        or ("org_dates"."rule_kind" = 'weekday' and "org_dates"."day" is null and "org_dates"."weekday" between 0 and 6 and "org_dates"."nth" in (1, 2, 3, 4, -1))
        or ("org_dates"."rule_kind" = 'workday' and "org_dates"."day" is null and "org_dates"."weekday" is null and "org_dates"."nth" in (1, -1)))
);
--> statement-breakpoint
ALTER TABLE "org_dates" ADD CONSTRAINT "org_dates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_dates" ADD CONSTRAINT "org_dates_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_dates" ADD CONSTRAINT "org_dates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "org_dates_workspace_idx" ON "org_dates" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "org_dates_seat_idx" ON "org_dates" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "org_dates_created_by_idx" ON "org_dates" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "org_dates" ADD CONSTRAINT "org_dates_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
