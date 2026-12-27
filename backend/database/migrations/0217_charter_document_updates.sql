-- What the worker's charter change scan may read (D4): the edits of the
-- documents that are a team's charter, and no other document's. Owned by
-- the migrations, so the worker's role reads it with the owner's rights
-- and needs no grant on `document_updates` itself.
CREATE VIEW "charter_document_updates" AS
SELECT "seq", "document_id", "update"
FROM "document_updates"
WHERE "document_id" IN (SELECT "document_id" FROM "workspace_charters");
