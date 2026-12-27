-- The other half of a team charter's words for the worker's change scan
-- (D4): the stored state of the documents that are a team's charter, and
-- no other document's. With it the worker reads no document's words
-- through `documents` itself, only what a document is. Owned by the
-- migrations, like `charter_document_updates`, so the worker's role reads
-- it with the owner's rights.
CREATE VIEW "charter_documents" AS
SELECT "id", "snapshot"
FROM "documents"
WHERE "id" IN (SELECT "document_id" FROM "workspace_charters");
