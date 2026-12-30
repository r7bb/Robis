ALTER TABLE "seats" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Seats already made keep the order the Seats page showed: when each was
-- made, then by name.
UPDATE "seats" SET "position" = ranked.n
FROM (
  SELECT "id", (row_number() OVER (
    PARTITION BY "workspace_id" ORDER BY "created_at", lower("name"), "id"
  ) - 1)::integer AS n
  FROM "seats"
) AS ranked
WHERE "seats"."id" = ranked."id";
