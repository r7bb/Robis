CREATE TABLE "handover_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"handover_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"label" text NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	CONSTRAINT "handover_items_label_length" CHECK (char_length("handover_items"."label") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "handovers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"from_term_id" uuid NOT NULL,
	"to_term_id" uuid,
	"opens_on" date NOT NULL,
	"closes_on" date NOT NULL,
	"letter_document_id" uuid,
	"retro_id" uuid,
	"state" text DEFAULT 'open' NOT NULL,
	"remove_access" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "handovers_days" CHECK ("handovers"."closes_on" >= "handovers"."opens_on"),
	CONSTRAINT "handovers_state" CHECK ("handovers"."state" in ('open', 'completed', 'cancelled')),
	CONSTRAINT "handovers_completed_at" CHECK (("handovers"."state" = 'completed') = ("handovers"."completed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handover_id_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handovers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_from_term_id_seat_terms_id_fk" FOREIGN KEY ("from_term_id") REFERENCES "public"."seat_terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_to_term_id_seat_terms_id_fk" FOREIGN KEY ("to_term_id") REFERENCES "public"."seat_terms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_letter_document_id_documents_id_fk" FOREIGN KEY ("letter_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_retro_id_retros_id_fk" FOREIGN KEY ("retro_id") REFERENCES "public"."retros"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "handover_items_position_key" ON "handover_items" USING btree ("handover_id","position");--> statement-breakpoint
CREATE INDEX "handover_items_workspace_idx" ON "handover_items" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "handover_items_done_by_idx" ON "handover_items" USING btree ("done_by");--> statement-breakpoint
CREATE UNIQUE INDEX "handovers_open_seat_key" ON "handovers" USING btree ("seat_id") WHERE "handovers"."state" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "handovers_from_term_key" ON "handovers" USING btree ("from_term_id") WHERE "handovers"."state" <> 'cancelled';--> statement-breakpoint
CREATE INDEX "handovers_seat_idx" ON "handovers" USING btree ("seat_id","created_at");--> statement-breakpoint
CREATE INDEX "handovers_open_idx" ON "handovers" USING btree ("closes_on") WHERE "handovers"."state" = 'open';--> statement-breakpoint
CREATE INDEX "handovers_to_term_idx" ON "handovers" USING btree ("to_term_id");--> statement-breakpoint
CREATE INDEX "handovers_letter_idx" ON "handovers" USING btree ("letter_document_id");--> statement-breakpoint
CREATE INDEX "handovers_retro_idx" ON "handovers" USING btree ("retro_id");--> statement-breakpoint
CREATE INDEX "handovers_created_by_idx" ON "handovers" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_from_term_id_ws_fk" FOREIGN KEY ("workspace_id", "from_term_id") REFERENCES "seat_terms" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_to_term_id_ws_fk" FOREIGN KEY ("workspace_id", "to_term_id") REFERENCES "seat_terms" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_letter_document_id_ws_fk" FOREIGN KEY ("workspace_id", "letter_document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_retro_id_ws_fk" FOREIGN KEY ("workspace_id", "retro_id") REFERENCES "retros" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handover_id_ws_fk" FOREIGN KEY ("workspace_id", "handover_id") REFERENCES "handovers" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
