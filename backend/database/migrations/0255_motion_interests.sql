CREATE TABLE "motion_interests" (
	"motion_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"user_id" uuid,
	"note" text,
	"declared_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "motion_interests_motion_id_seat_id_pk" PRIMARY KEY("motion_id","seat_id"),
	CONSTRAINT "motion_interests_note_length" CHECK (char_length("motion_interests"."note") between 1 and 280)
);
--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_motion_id_motions_id_fk" FOREIGN KEY ("motion_id") REFERENCES "public"."motions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "motion_interests_workspace_idx" ON "motion_interests" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "motion_interests_seat_idx" ON "motion_interests" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "motion_interests_user_idx" ON "motion_interests" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "motion_interests" ADD CONSTRAINT "motion_interests_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
