CREATE TABLE "seat_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"user_id" uuid,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seat_terms_dates" CHECK ("seat_terms"."ends_on" >= "seat_terms"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"duties" text,
	"voting" boolean DEFAULT false NOT NULL,
	"term_months" smallint DEFAULT 12 NOT NULL,
	"binder_document_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "seats_name_length" CHECK (char_length("seats"."name") between 1 and 80),
	CONSTRAINT "seats_description_length" CHECK (char_length("seats"."description") <= 500),
	CONSTRAINT "seats_duties_length" CHECK (char_length("seats"."duties") <= 4000),
	CONSTRAINT "seats_term_months" CHECK ("seats"."term_months" between 1 and 48)
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "owner_seat_id" uuid;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "owner_seat_id" uuid;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "owner_seat_id" uuid;--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_binder_document_id_documents_id_fk" FOREIGN KEY ("binder_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seat_terms_seat_idx" ON "seat_terms" USING btree ("seat_id","starts_on");--> statement-breakpoint
CREATE INDEX "seat_terms_workspace_idx" ON "seat_terms" USING btree ("workspace_id","ends_on");--> statement-breakpoint
CREATE INDEX "seat_terms_user_idx" ON "seat_terms" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "seat_terms_created_by_idx" ON "seat_terms" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "seats_workspace_name_key" ON "seats" USING btree ("workspace_id",lower("name")) WHERE "seats"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "seats_workspace_idx" ON "seats" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "seats_binder_idx" ON "seats" USING btree ("binder_document_id");--> statement-breakpoint
CREATE INDEX "seats_created_by_idx" ON "seats" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_owner_seat_id_seats_id_fk" FOREIGN KEY ("owner_seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_seat_id_seats_id_fk" FOREIGN KEY ("owner_seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_owner_seat_id_seats_id_fk" FOREIGN KEY ("owner_seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decisions_owner_seat_idx" ON "decisions" USING btree ("workspace_id","owner_seat_id") WHERE "decisions"."owner_seat_id" is not null;--> statement-breakpoint
CREATE INDEX "documents_owner_seat_idx" ON "documents" USING btree ("workspace_id","owner_seat_id") WHERE "documents"."owner_seat_id" is not null;--> statement-breakpoint
CREATE INDEX "issues_owner_seat_idx" ON "issues" USING btree ("workspace_id","owner_seat_id") WHERE "issues"."owner_seat_id" is not null;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "seat_terms" ADD CONSTRAINT "seat_terms_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_binder_document_id_ws_fk" FOREIGN KEY ("workspace_id", "binder_document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_owner_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "owner_seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_owner_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "owner_seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "owner_seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
