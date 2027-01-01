/*
 * The append-only guards asked `TG_OP = 'DELETE' AND NOT EXISTS (SELECT ...)`
 * in one expression. Once Postgres keeps a generic plan for it, which it
 * does after a few runs when the table is small, the plan still names the
 * parent table, and running it checks the caller may read that table even
 * on an UPDATE, where the test never runs. The eraser may not read
 * workspaces, so erasing someone's personal audit fields could fail with
 * "permission denied for table workspaces". Asking about the parent only
 * inside a DELETE keeps it out of every UPDATE's plan. What each guard
 * allows is unchanged.
 */
CREATE OR REPLACE FUNCTION "audit_events_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		IF NOT EXISTS (SELECT 1 FROM "workspaces" WHERE "id" = OLD.workspace_id) THEN
			RETURN OLD;
		END IF;
	ELSIF NEW.personal IS NULL AND NEW.personal_salt IS NULL AND NEW.personal_subject_id IS NULL
		AND NEW.id = OLD.id AND NEW.workspace_id = OLD.workspace_id AND NEW.seq = OLD.seq
		AND NEW.actor_id IS NOT DISTINCT FROM OLD.actor_id AND NEW.actor_kind = OLD.actor_kind
		AND NEW.request_id IS NOT DISTINCT FROM OLD.request_id
		AND NEW.entity_type = OLD.entity_type AND NEW.entity_id = OLD.entity_id
		AND NEW.event_type = OLD.event_type AND NEW.payload = OLD.payload
		AND NEW.created_at = OLD.created_at AND NEW.prev_hash IS NOT DISTINCT FROM OLD.prev_hash
		AND NEW.hash = OLD.hash AND NEW.key_id IS NOT DISTINCT FROM OLD.key_id
		AND NEW.personal_commitment IS NOT DISTINCT FROM OLD.personal_commitment
	THEN
		RETURN NEW;
	END IF;

	RAISE EXCEPTION 'audit_events is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "account_events_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		IF NOT EXISTS (SELECT 1 FROM "users" WHERE "id" = OLD.user_id) THEN
			RETURN OLD;
		END IF;
	END IF;
	RAISE EXCEPTION 'account_events is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;
