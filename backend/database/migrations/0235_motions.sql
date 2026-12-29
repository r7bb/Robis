CREATE TABLE "meeting_presence" (
	"meeting_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"marked_by" uuid,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_presence_meeting_id_user_id_pk" PRIMARY KEY("meeting_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "motion_ballots" (
	"motion_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"voted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "motion_ballots_motion_id_seat_id_pk" PRIMARY KEY("motion_id","seat_id")
);
--> statement-breakpoint
CREATE TABLE "motion_totals" (
	"motion_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"yes" integer DEFAULT 0 NOT NULL,
	"no" integer DEFAULT 0 NOT NULL,
	"abstain" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "motion_totals_not_negative" CHECK ("motion_totals"."yes" >= 0 and "motion_totals"."no" >= 0 and "motion_totals"."abstain" >= 0)
);
--> statement-breakpoint
CREATE TABLE "motion_votes" (
	"motion_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"user_id" uuid,
	"vote" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "motion_votes_motion_id_seat_id_pk" PRIMARY KEY("motion_id","seat_id"),
	CONSTRAINT "motion_votes_vote_known" CHECK ("motion_votes"."vote" in ('yes', 'no', 'abstain'))
);
--> statement-breakpoint
CREATE TABLE "motions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"text" text NOT NULL,
	"original_text" text NOT NULL,
	"moved_by_seat_id" uuid,
	"moved_by_user_id" uuid,
	"seconded_by_seat_id" uuid,
	"seconded_by_user_id" uuid,
	"parent_motion_id" uuid,
	"state" text DEFAULT 'moved' NOT NULL,
	"method" text,
	"decision_id" uuid,
	"opened_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "motions_state_known" CHECK ("motions"."state" in ('moved', 'seconded', 'debating', 'voting', 'adopted', 'failed', 'withdrawn')),
	CONSTRAINT "motions_method_known" CHECK ("motions"."method" is null or "motions"."method" in ('voice', 'hands', 'roll_call', 'secret')),
	CONSTRAINT "motions_text_length" CHECK (char_length("motions"."text") between 1 and 2000),
	CONSTRAINT "motions_original_text_length" CHECK (char_length("motions"."original_text") between 1 and 2000),
	CONSTRAINT "motions_second_not_mover" CHECK ("motions"."seconded_by_seat_id" is null or "motions"."seconded_by_seat_id" is distinct from "motions"."moved_by_seat_id"),
	CONSTRAINT "motions_voting_has_method" CHECK ("motions"."state" not in ('voting', 'adopted', 'failed') or "motions"."method" is not null),
	CONSTRAINT "motions_not_own_parent" CHECK ("motions"."parent_motion_id" is distinct from "motions"."id")
);
--> statement-breakpoint
CREATE TABLE "quorum_rules" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"value" smallint,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quorum_rules_kind_known" CHECK ("quorum_rules"."kind" in ('majority', 'count', 'share')),
	CONSTRAINT "quorum_rules_value" CHECK (("quorum_rules"."kind" = 'majority' and "quorum_rules"."value" is null)
        or ("quorum_rules"."kind" = 'count' and "quorum_rules"."value" between 1 and 200)
        or ("quorum_rules"."kind" = 'share' and "quorum_rules"."value" between 1 and 100))
);
--> statement-breakpoint
ALTER TABLE "meeting_presence" ADD CONSTRAINT "meeting_presence_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_presence" ADD CONSTRAINT "meeting_presence_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_presence" ADD CONSTRAINT "meeting_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_presence" ADD CONSTRAINT "meeting_presence_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_ballots" ADD CONSTRAINT "motion_ballots_motion_id_motions_id_fk" FOREIGN KEY ("motion_id") REFERENCES "public"."motions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_ballots" ADD CONSTRAINT "motion_ballots_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_ballots" ADD CONSTRAINT "motion_ballots_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_totals" ADD CONSTRAINT "motion_totals_motion_id_motions_id_fk" FOREIGN KEY ("motion_id") REFERENCES "public"."motions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_totals" ADD CONSTRAINT "motion_totals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_motion_id_motions_id_fk" FOREIGN KEY ("motion_id") REFERENCES "public"."motions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_moved_by_seat_id_seats_id_fk" FOREIGN KEY ("moved_by_seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_moved_by_user_id_users_id_fk" FOREIGN KEY ("moved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_seconded_by_seat_id_seats_id_fk" FOREIGN KEY ("seconded_by_seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_seconded_by_user_id_users_id_fk" FOREIGN KEY ("seconded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_parent_motion_id_motions_id_fk" FOREIGN KEY ("parent_motion_id") REFERENCES "public"."motions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quorum_rules" ADD CONSTRAINT "quorum_rules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quorum_rules" ADD CONSTRAINT "quorum_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_presence_workspace_idx" ON "meeting_presence" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_presence_user_idx" ON "meeting_presence" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meeting_presence_marked_by_idx" ON "meeting_presence" USING btree ("marked_by");--> statement-breakpoint
CREATE INDEX "motion_ballots_workspace_idx" ON "motion_ballots" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "motion_ballots_seat_idx" ON "motion_ballots" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "motion_totals_workspace_idx" ON "motion_totals" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "motion_votes_workspace_idx" ON "motion_votes" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "motion_votes_seat_idx" ON "motion_votes" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "motion_votes_user_idx" ON "motion_votes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "motions_meeting_idx" ON "motions" USING btree ("workspace_id","meeting_id","created_at");--> statement-breakpoint
CREATE INDEX "motions_parent_idx" ON "motions" USING btree ("parent_motion_id") WHERE "motions"."parent_motion_id" is not null;--> statement-breakpoint
CREATE INDEX "motions_moved_by_seat_idx" ON "motions" USING btree ("moved_by_seat_id");--> statement-breakpoint
CREATE INDEX "motions_moved_by_user_idx" ON "motions" USING btree ("moved_by_user_id");--> statement-breakpoint
CREATE INDEX "motions_seconded_by_seat_idx" ON "motions" USING btree ("seconded_by_seat_id");--> statement-breakpoint
CREATE INDEX "motions_seconded_by_user_idx" ON "motions" USING btree ("seconded_by_user_id");--> statement-breakpoint
CREATE INDEX "motions_decision_idx" ON "motions" USING btree ("decision_id") WHERE "motions"."decision_id" is not null;--> statement-breakpoint
CREATE INDEX "quorum_rules_updated_by_idx" ON "quorum_rules" USING btree ("updated_by");--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "meeting_presence" ADD CONSTRAINT "meeting_presence_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_moved_by_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "moved_by_seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_seconded_by_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seconded_by_seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_parent_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "parent_motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motion_votes" ADD CONSTRAINT "motion_votes_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motion_ballots" ADD CONSTRAINT "motion_ballots_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motion_ballots" ADD CONSTRAINT "motion_ballots_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motion_totals" ADD CONSTRAINT "motion_totals_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
