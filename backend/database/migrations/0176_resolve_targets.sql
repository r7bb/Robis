ALTER TABLE "issues" ADD COLUMN "priority_since" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "resolve_targets" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Issues already here start their clock when they were filed, not now.
UPDATE "issues" SET "priority_since" = "created_at";--> statement-breakpoint
-- When an issue's priority was set: stamped whenever it changes, whichever
-- write path changed it, so a resolve target runs from the priority it has.
-- A value given while the priority is unchanged is kept (a correction, a test).
CREATE FUNCTION issues_priority_since() RETURNS trigger AS $$
BEGIN
  IF OLD.priority IS DISTINCT FROM NEW.priority THEN
    NEW.priority_since := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER issues_priority_since
  BEFORE UPDATE OF priority ON issues
  FOR EACH ROW EXECUTE FUNCTION issues_priority_since();
