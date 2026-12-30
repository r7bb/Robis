CREATE TABLE "signup_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"waitlisted" boolean NOT NULL,
	"signed_up_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"credited_at" timestamp with time zone,
	"service_hours_id" uuid,
	CONSTRAINT "signup_entries_credited" CHECK ("signup_entries"."credited_at" is null or not "signup_entries"."waitlisted")
);
--> statement-breakpoint
CREATE TABLE "signup_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"held_on" date NOT NULL,
	"place" text,
	"note" text,
	"closed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_sheets_title_length" CHECK (char_length("signup_sheets"."title") between 1 and 120),
	CONSTRAINT "signup_sheets_place_length" CHECK (char_length("signup_sheets"."place") between 1 and 120),
	CONSTRAINT "signup_sheets_note_length" CHECK (char_length("signup_sheets"."note") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "signup_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"label" text NOT NULL,
	"starts_minute" smallint,
	"ends_minute" smallint,
	"spots" smallint NOT NULL,
	"quarters" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_shifts_label_length" CHECK (char_length("signup_shifts"."label") between 1 and 80),
	CONSTRAINT "signup_shifts_position" CHECK ("signup_shifts"."position" between 0 and 19),
	CONSTRAINT "signup_shifts_spots" CHECK ("signup_shifts"."spots" between 1 and 200),
	CONSTRAINT "signup_shifts_quarters" CHECK ("signup_shifts"."quarters" between 1 and 96),
	CONSTRAINT "signup_shifts_times" CHECK (("signup_shifts"."starts_minute" is null and "signup_shifts"."ends_minute" is null)
        or ("signup_shifts"."starts_minute" between 0 and 1439 and "signup_shifts"."ends_minute" between 1 and 1439
          and "signup_shifts"."ends_minute" > "signup_shifts"."starts_minute"))
);
--> statement-breakpoint
ALTER TABLE "notification_settings" DROP CONSTRAINT "notification_settings_kind";--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_shift_id_signup_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."signup_shifts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_service_hours_id_service_hours_id_fk" FOREIGN KEY ("service_hours_id") REFERENCES "public"."service_hours"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_sheets" ADD CONSTRAINT "signup_sheets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_sheets" ADD CONSTRAINT "signup_sheets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_shifts" ADD CONSTRAINT "signup_shifts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_shifts" ADD CONSTRAINT "signup_shifts_sheet_id_signup_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."signup_sheets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signup_entries_shift_member_key" ON "signup_entries" USING btree ("shift_id","member_id");--> statement-breakpoint
CREATE INDEX "signup_entries_shift_idx" ON "signup_entries" USING btree ("shift_id","waitlisted","signed_up_at");--> statement-breakpoint
CREATE INDEX "signup_entries_member_idx" ON "signup_entries" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "signup_entries_workspace_idx" ON "signup_entries" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "signup_entries_service_hours_idx" ON "signup_entries" USING btree ("service_hours_id");--> statement-breakpoint
CREATE INDEX "signup_sheets_workspace_idx" ON "signup_sheets" USING btree ("workspace_id","held_on");--> statement-breakpoint
CREATE INDEX "signup_sheets_created_by_idx" ON "signup_sheets" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "signup_shifts_sheet_idx" ON "signup_shifts" USING btree ("sheet_id","position");--> statement-breakpoint
CREATE INDEX "signup_shifts_workspace_idx" ON "signup_shifts" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_kind" CHECK ("notification_settings"."kind" in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet'));--> statement-breakpoint
ALTER TABLE "signup_sheets" ADD CONSTRAINT "signup_sheets_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "signup_shifts" ADD CONSTRAINT "signup_shifts_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "service_hours" ADD CONSTRAINT "service_hours_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "signup_shifts" ADD CONSTRAINT "signup_shifts_sheet_id_ws_fk" FOREIGN KEY ("workspace_id", "sheet_id") REFERENCES "signup_sheets" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_shift_id_ws_fk" FOREIGN KEY ("workspace_id", "shift_id") REFERENCES "signup_shifts" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "signup_entries" ADD CONSTRAINT "signup_entries_service_hours_id_ws_fk" FOREIGN KEY ("workspace_id", "service_hours_id") REFERENCES "service_hours" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;