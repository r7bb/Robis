ALTER TABLE "meeting_agenda_items" ADD COLUMN "consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD COLUMN "pulled_by" uuid;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD COLUMN "pulled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "motions" ADD COLUMN "consent_agenda" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_pulled_by_users_id_fk" FOREIGN KEY ("pulled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_agenda_items_pulled_by_idx" ON "meeting_agenda_items" USING btree ("pulled_by") WHERE "meeting_agenda_items"."pulled_by" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "motions_one_consent_agenda" ON "motions" USING btree ("meeting_id") WHERE "motions"."consent_agenda" and "motions"."state" not in ('failed', 'withdrawn');--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_pulled" CHECK (("meeting_agenda_items"."pulled_at" is null or "meeting_agenda_items"."consent") and ("meeting_agenda_items"."pulled_by" is null or "meeting_agenda_items"."pulled_at" is not null));--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_consent_agenda_main" CHECK (not "motions"."consent_agenda" or ("motions"."parent_motion_id" is null and "motions"."minutes_id" is null));