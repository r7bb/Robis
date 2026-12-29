CREATE TABLE "minutes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"drafted_by" uuid,
	"submitted_at" timestamp with time zone,
	"approved_by_motion_id" uuid,
	"approved_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	"content_hash" text,
	"signature" text,
	"key_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "minutes_state_known" CHECK ("minutes"."state" in ('draft', 'submitted', 'approved')),
	CONSTRAINT "minutes_approved_holds" CHECK ("minutes"."state" <> 'approved' or ("minutes"."approved_at" is not null and "minutes"."content_hash" is not null and "minutes"."version" > 0)),
	CONSTRAINT "minutes_content_hash_shape" CHECK ("minutes"."content_hash" is null or "minutes"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "minutes_signed_by_key" CHECK (("minutes"."signature" is null) = ("minutes"."key_id" is null))
);
--> statement-breakpoint
CREATE TABLE "minutes_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"minutes_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"text" text NOT NULL,
	"content_hash" text NOT NULL,
	"signature" text,
	"key_id" text,
	"motion_id" uuid,
	"approved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "minutes_versions_version_positive" CHECK ("minutes_versions"."version" > 0),
	CONSTRAINT "minutes_versions_content_hash_shape" CHECK ("minutes_versions"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "minutes_versions_signed_by_key" CHECK (("minutes_versions"."signature" is null) = ("minutes_versions"."key_id" is null))
);
--> statement-breakpoint
ALTER TABLE "motions" ADD COLUMN "minutes_id" uuid;--> statement-breakpoint
ALTER TABLE "motions" ADD COLUMN "minutes_action" text;--> statement-breakpoint
ALTER TABLE "motions" ADD COLUMN "minutes_text" text;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_drafted_by_users_id_fk" FOREIGN KEY ("drafted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_approved_by_motion_id_motions_id_fk" FOREIGN KEY ("approved_by_motion_id") REFERENCES "public"."motions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_minutes_id_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."minutes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_motion_id_motions_id_fk" FOREIGN KEY ("motion_id") REFERENCES "public"."motions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "minutes_meeting_key" ON "minutes" USING btree ("meeting_id");--> statement-breakpoint
CREATE UNIQUE INDEX "minutes_document_key" ON "minutes" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "minutes_workspace_idx" ON "minutes" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "minutes_drafted_by_idx" ON "minutes" USING btree ("drafted_by");--> statement-breakpoint
CREATE INDEX "minutes_approved_by_motion_idx" ON "minutes" USING btree ("approved_by_motion_id") WHERE "minutes"."approved_by_motion_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "minutes_versions_minutes_version_key" ON "minutes_versions" USING btree ("minutes_id","version");--> statement-breakpoint
CREATE INDEX "minutes_versions_workspace_idx" ON "minutes_versions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "minutes_versions_motion_idx" ON "minutes_versions" USING btree ("motion_id") WHERE "minutes_versions"."motion_id" is not null;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_id_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."minutes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "motions_minutes_idx" ON "motions" USING btree ("minutes_id") WHERE "motions"."minutes_id" is not null;--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_action_known" CHECK ("motions"."minutes_action" is null or "motions"."minutes_action" in ('approve', 'correct'));--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_action_given" CHECK ("motions"."minutes_id" is null or "motions"."minutes_action" is not null);--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_text" CHECK (("motions"."minutes_text" is null) = ("motions"."minutes_action" is distinct from 'correct')
        and ("motions"."minutes_text" is null or char_length("motions"."minutes_text") between 1 and 100000));--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_approved_by_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "approved_by_motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_minutes_id_ws_fk" FOREIGN KEY ("workspace_id", "minutes_id") REFERENCES "minutes" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_motion_id_ws_fk" FOREIGN KEY ("workspace_id", "motion_id") REFERENCES "motions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_id_ws_fk" FOREIGN KEY ("workspace_id", "minutes_id") REFERENCES "minutes" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
/*
 * Approved minutes are read only (O5): no stored edit reaches their
 * document, whichever role or path writes it. The minutes row is read FOR
 * SHARE, so an edit waits for an approval in progress and then sees it,
 * and an approval waits for an edit in progress, which its text then
 * holds. A correcting motion writes its text inside the transaction that
 * moves the row out of 'approved' and back. SECURITY DEFINER: the gateway
 * may read the row but not lock it.
 */
CREATE FUNCTION "robis_minutes_lock"() RETURNS trigger
	LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
	standing text;
BEGIN
	SELECT "state" INTO standing FROM "minutes" WHERE "document_id" = NEW."document_id" FOR SHARE;
	IF standing = 'approved' THEN
		RAISE EXCEPTION 'approved minutes are read only: a correcting motion changes them' USING ERRCODE = 'RM001';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "document_updates_minutes_lock"
	BEFORE INSERT ON "document_updates"
	FOR EACH ROW EXECUTE FUNCTION "robis_minutes_lock"();
