ALTER TABLE "workspaces" ADD COLUMN "organization_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Seats, motions and yearly dates were live for every workspace before this
-- switch: a workspace already using them keeps them, unless it is a course.
UPDATE "workspaces" SET "organization_mode" = true
WHERE NOT "course_mode" AND (
  EXISTS (SELECT 1 FROM "seats" s WHERE s."workspace_id" = "workspaces"."id")
  OR EXISTS (SELECT 1 FROM "motions" m WHERE m."workspace_id" = "workspaces"."id")
  OR EXISTS (SELECT 1 FROM "org_dates" d WHERE d."workspace_id" = "workspaces"."id")
);
