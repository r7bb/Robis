-- Chat link codes: PREPEND this to the generated migration, before its
-- ALTER TABLE "chat_link_requests" ADD COLUMN "code_hash" text NOT NULL.
-- A waiting link lasts ten minutes and has no code yet, so any left from
-- before could never be confirmed; clearing them lets the NOT NULL column
-- be added to a table that is not empty.
DELETE FROM "chat_link_requests";
