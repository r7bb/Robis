ALTER TABLE "minutes" DROP CONSTRAINT "minutes_meeting_id_meetings_id_fk";
--> statement-breakpoint
ALTER TABLE "minutes" DROP CONSTRAINT "minutes_document_id_documents_id_fk";
--> statement-breakpoint
ALTER TABLE "minutes" ADD COLUMN "submitted_hash" text;--> statement-breakpoint
ALTER TABLE "motions" ADD COLUMN "minutes_text_hash" text;--> statement-breakpoint
-- Before the checks below: minutes submitted before 0239 have no hash of
-- what was submitted, so they go back to draft for the chair to submit
-- again; a motion about minutes gets the hash of the text it carries,
-- the version it approved, or none that can match (so an open approval
-- from before is refused when closed, and is withdrawn or voided).
UPDATE "minutes" SET "state" = 'draft', "submitted_at" = NULL WHERE "state" = 'submitted';
--> statement-breakpoint
UPDATE "motions" AS m SET "minutes_text_hash" = coalesce(
	encode(sha256(convert_to(m."minutes_text", 'UTF8')), 'hex'),
	(SELECT v."content_hash" FROM "minutes_versions" AS v WHERE v."motion_id" = m."id"),
	repeat('0', 64)
) WHERE m."minutes_action" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_submitted_hash" CHECK (("minutes"."state" <> 'submitted' or "minutes"."submitted_hash" is not null)
        and ("minutes"."submitted_hash" is null or "minutes"."submitted_hash" ~ '^[0-9a-f]{64}$'));--> statement-breakpoint
ALTER TABLE "motions" ADD CONSTRAINT "motions_minutes_text_hash" CHECK (("motions"."minutes_text_hash" is null) = ("motions"."minutes_action" is null)
        and ("motions"."minutes_text_hash" is null or "motions"."minutes_text_hash" ~ '^[0-9a-f]{64}$'));
--> statement-breakpoint
/*
 * Minutes' lock, widened (O5 review). Submitted minutes are frozen as
 * approved ones are, so what a motion approves is what was submitted. Two
 * transaction-local settings let the two writers that must through:
 * robis.minutes_settling, set to the minutes' id by the motion settling
 * them (a correction writes its text, the row and a new version), and
 * robis.compacting, set by compaction, which folds the update log into
 * the snapshot and keeps the words. A cascade from a deletion the
 * database makes itself (pg_trigger_depth() > 1: a workspace going, a
 * motion or person gone) passes too. SECURITY DEFINER: the gateway may
 * read the minutes row but not lock it.
 */
CREATE FUNCTION "robis_minutes_refuse"(standing text) RETURNS void
	LANGUAGE plpgsql AS $$
BEGIN
	IF standing = 'approved' THEN
		RAISE EXCEPTION 'approved minutes are read only: a correcting motion changes them' USING ERRCODE = 'RM001';
	ELSIF standing = 'submitted' THEN
		RAISE EXCEPTION 'submitted minutes are read only: the chair may take them back to draft' USING ERRCODE = 'RM002';
	END IF;
END;
$$;
--> statement-breakpoint
/* Whether the document is minutes this transaction may not write: submitted or approved, and not being settled. */
CREATE FUNCTION "robis_minutes_standing"(doc uuid) RETURNS text
	LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
	which uuid;
	standing text;
BEGIN
	SELECT "id", "state" INTO which, standing FROM "minutes" WHERE "document_id" = doc FOR SHARE;
	IF standing IN ('submitted', 'approved')
		AND current_setting('robis.minutes_settling', true) IS DISTINCT FROM which::text THEN
		RETURN standing;
	END IF;
	RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "robis_minutes_lock"() RETURNS trigger
	LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
	PERFORM "robis_minutes_refuse"("robis_minutes_standing"(NEW."document_id"));
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "robis_minutes_updates_guard"() RETURNS trigger
	LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
	IF pg_trigger_depth() = 1 AND current_setting('robis.compacting', true) IS DISTINCT FROM 'on' THEN
		PERFORM "robis_minutes_refuse"("robis_minutes_standing"(OLD."document_id"));
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "document_updates_minutes_guard"
	BEFORE UPDATE OR DELETE ON "document_updates"
	FOR EACH ROW EXECUTE FUNCTION "robis_minutes_updates_guard"();
--> statement-breakpoint
CREATE FUNCTION "robis_minutes_document_guard"() RETURNS trigger
	LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
	IF pg_trigger_depth() = 1
		AND (OLD."title" IS DISTINCT FROM NEW."title"
			OR current_setting('robis.compacting', true) IS DISTINCT FROM 'on') THEN
		PERFORM "robis_minutes_refuse"("robis_minutes_standing"(OLD."id"));
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "documents_minutes_guard"
	BEFORE UPDATE OF "snapshot", "title" ON "documents"
	FOR EACH ROW
	WHEN (OLD."snapshot" IS DISTINCT FROM NEW."snapshot" OR OLD."title" IS DISTINCT FROM NEW."title")
	EXECUTE FUNCTION "robis_minutes_document_guard"();
--> statement-breakpoint
CREATE FUNCTION "robis_minutes_row_guard"() RETURNS trigger
	LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
	IF OLD."state" = 'approved' AND pg_trigger_depth() = 1
		AND current_setting('robis.minutes_settling', true) IS DISTINCT FROM OLD."id"::text THEN
		PERFORM "robis_minutes_refuse"('approved');
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "minutes_approved_guard"
	BEFORE UPDATE OR DELETE ON "minutes"
	FOR EACH ROW EXECUTE FUNCTION "robis_minutes_row_guard"();
--> statement-breakpoint
CREATE FUNCTION "robis_minutes_versions_guard"() RETURNS trigger
	LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
	IF pg_trigger_depth() = 1 THEN
		PERFORM "robis_minutes_refuse"('approved');
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "minutes_versions_kept"
	BEFORE UPDATE OR DELETE ON "minutes_versions"
	FOR EACH ROW EXECUTE FUNCTION "robis_minutes_versions_guard"();
