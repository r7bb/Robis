CREATE TABLE "service_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"served_on" date NOT NULL,
	"quarters" smallint NOT NULL,
	"what" text NOT NULL,
	"note" text,
	"status" text NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_hours_quarters" CHECK ("service_hours"."quarters" between 1 and 96),
	CONSTRAINT "service_hours_what_length" CHECK (char_length("service_hours"."what") between 1 and 200),
	CONSTRAINT "service_hours_note_length" CHECK (char_length("service_hours"."note") between 1 and 500),
	CONSTRAINT "service_hours_reason_length" CHECK (char_length("service_hours"."decline_reason") between 1 and 200),
	CONSTRAINT "service_hours_status_known" CHECK ("service_hours"."status" in ('pending', 'approved', 'declined')),
	CONSTRAINT "service_hours_decided" CHECK (("service_hours"."status" = 'pending') = ("service_hours"."decided_at" is null)
        and ("service_hours"."decline_reason" is null or "service_hours"."status" = 'declined'))
);
--> statement-breakpoint
ALTER TABLE "service_hours" ADD CONSTRAINT "service_hours_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_hours" ADD CONSTRAINT "service_hours_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_hours" ADD CONSTRAINT "service_hours_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_hours_workspace_idx" ON "service_hours" USING btree ("workspace_id","served_on");--> statement-breakpoint
CREATE INDEX "service_hours_pending_idx" ON "service_hours" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "service_hours_member_idx" ON "service_hours" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "service_hours_decided_by_idx" ON "service_hours" USING btree ("decided_by");