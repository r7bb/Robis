CREATE TABLE "committee_members" (
	"committee_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "committee_members_committee_id_user_id_pk" PRIMARY KEY("committee_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "committees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"purpose" text,
	"chair_id" uuid,
	"terms_document_id" uuid,
	"terms_review_on" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "committees_name_length" CHECK (char_length("committees"."name") between 1 and 80),
	CONSTRAINT "committees_purpose_length" CHECK ("committees"."purpose" is null or char_length("committees"."purpose") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "committee_members" ADD CONSTRAINT "committee_members_committee_id_committees_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_members" ADD CONSTRAINT "committee_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_members" ADD CONSTRAINT "committee_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_chair_id_users_id_fk" FOREIGN KEY ("chair_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_terms_document_id_documents_id_fk" FOREIGN KEY ("terms_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "committee_members_workspace_user_idx" ON "committee_members" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "committee_members_user_idx" ON "committee_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "committees_name_key" ON "committees" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "committees_chair_idx" ON "committees" USING btree ("chair_id");--> statement-breakpoint
CREATE INDEX "committees_terms_document_idx" ON "committees" USING btree ("terms_document_id");--> statement-breakpoint
CREATE INDEX "committees_created_by_idx" ON "committees" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "committee_members" ADD CONSTRAINT "committee_members_committee_id_ws_fk" FOREIGN KEY ("workspace_id", "committee_id") REFERENCES "committees" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "committees" ADD CONSTRAINT "committees_terms_document_id_ws_fk" FOREIGN KEY ("workspace_id", "terms_document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
