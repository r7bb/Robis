import {
  documentConfirmPeople,
  documentConfirmRounds,
  documents,
  documentVisibleTo,
  type Executor,
  workspaces,
} from '@robis/database';
import { DOCUMENT_VERSION_SHOWN } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';

/** More than any one person is asked to confirm; a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * Read and confirm in a person's own copy: each time they were asked to
 * confirm a document, when they were asked, by when, whether and when they
 * confirmed, and the start of the fingerprint of the text they confirmed.
 * The document's title only while they may still open it. Who asked, and
 * who else was asked, are other people, and stay out.
 */
export async function documentConfirmationsOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      document: documents.title,
      askedAt: documentConfirmRounds.createdAt,
      dueOn: documentConfirmRounds.dueOn,
      confirmedAt: documentConfirmPeople.confirmedAt,
      confirmedHash: documentConfirmPeople.confirmedHash,
    })
    .from(documentConfirmPeople)
    .innerJoin(
      documentConfirmRounds,
      and(
        eq(documentConfirmRounds.id, documentConfirmPeople.roundId),
        eq(documentConfirmRounds.workspaceId, documentConfirmPeople.workspaceId),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, documentConfirmPeople.workspaceId))
    .leftJoin(
      documents,
      and(
        eq(documents.id, documentConfirmRounds.documentId),
        eq(documents.workspaceId, documentConfirmRounds.workspaceId),
        documentVisibleTo(userId),
      ),
    )
    .where(eq(documentConfirmPeople.userId, userId))
    .orderBy(asc(workspaces.name), asc(documentConfirmRounds.createdAt))
    .limit(ROWS_MAX);
  return rows.map(({ confirmedHash, ...row }) => ({
    ...row,
    version: confirmedHash ? confirmedHash.slice(0, DOCUMENT_VERSION_SHOWN) : null,
  }));
}
