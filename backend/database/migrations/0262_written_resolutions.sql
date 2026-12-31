CREATE TABLE "resolution_seats" (
	"resolution_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"answer" text,
	"declared" boolean DEFAULT false NOT NULL,
	"declared_note" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "resolution_seats_resolution_id_seat_id_pk" PRIMARY KEY("resolution_id","seat_id"),
	CONSTRAINT "resolution_seats_answer_known" CHECK ("resolution_seats"."answer" is null or "resolution_seats"."answer" in ('agree', 'disagree', 'abstain')),
	CONSTRAINT "resolution_seats_declared_silent" CHECK (not ("resolution_seats"."declared" and "resolution_seats"."answer" is not null)),
	CONSTRAINT "resolution_seats_declared_note" CHECK ("resolution_seats"."declared_note" is null or ("resolution_seats"."declared" and char_length("resolution_seats"."declared_note") between 1 and 280))
);
--> statement-breakpoint
CREATE TABLE "resolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"text" text NOT NULL,
	"note" text,
	"rule" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"proposed_by" uuid,
	"closed_at" timestamp with time zone,
	"decision_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolutions_text_length" CHECK (char_length("resolutions"."text") between 1 and 2000),
	CONSTRAINT "resolutions_note_length" CHECK (char_length("resolutions"."note") between 1 and 1000),
	CONSTRAINT "resolutions_rule_known" CHECK ("resolutions"."rule" in ('unanimous', 'majority')),
	CONSTRAINT "resolutions_state_known" CHECK ("resolutions"."state" in ('open', 'passed', 'failed', 'withdrawn', 'lapsed')),
	CONSTRAINT "resolutions_closed_at" CHECK (("resolutions"."state" = 'open') = ("resolutions"."closed_at" is null)),
	CONSTRAINT "resolutions_decision_passed" CHECK ("resolutions"."decision_id" is null or "resolutions"."state" = 'passed')
);
--> statement-breakpoint
ALTER TABLE "decision_sources" DROP CONSTRAINT "decision_sources_kind_known";--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_resolution_id_resolutions_id_fk" FOREIGN KEY ("resolution_id") REFERENCES "public"."resolutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolutions" ADD CONSTRAINT "resolutions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolutions" ADD CONSTRAINT "resolutions_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolutions" ADD CONSTRAINT "resolutions_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resolution_seats_workspace_idx" ON "resolution_seats" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "resolution_seats_seat_idx" ON "resolution_seats" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "resolution_seats_answered_by_idx" ON "resolution_seats" USING btree ("answered_by");--> statement-breakpoint
CREATE INDEX "resolutions_workspace_idx" ON "resolutions" USING btree ("workspace_id","state","closes_at");--> statement-breakpoint
CREATE INDEX "resolutions_proposed_by_idx" ON "resolutions" USING btree ("proposed_by");--> statement-breakpoint
CREATE INDEX "resolutions_decision_idx" ON "resolutions" USING btree ("decision_id") WHERE "resolutions"."decision_id" is not null;--> statement-breakpoint
ALTER TABLE "decision_sources" ADD CONSTRAINT "decision_sources_kind_known" CHECK ("decision_sources"."kind" in ('message', 'thread', 'reply', 'meeting', 'issue', 'document', 'comment', 'resolution'));--> statement-breakpoint
ALTER TABLE "resolutions" ADD CONSTRAINT "resolutions_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "resolutions" ADD CONSTRAINT "resolutions_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_resolution_id_ws_fk" FOREIGN KEY ("workspace_id", "resolution_id") REFERENCES "resolutions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "resolution_seats" ADD CONSTRAINT "resolution_seats_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
