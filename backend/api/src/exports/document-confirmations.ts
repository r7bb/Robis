import { documentConfirmPeople, documentConfirmRounds, type Executor } from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/**
 * Read and confirm in a workspace export: each round on a document the
 * export holds, with the hash of the text it asked about, and each person
 * asked with when they confirmed and the hash of what they confirmed, as
 * whoever may edit the document reads them in the app.
 */
export async function documentConfirmationRows(
  db: Executor,
  workspaceId: string,
  docIds: ReadonlySet<string>,
) {
  const [rounds, people] = await Promise.all([
    db
      .select()
      .from(documentConfirmRounds)
      .where(eq(documentConfirmRounds.workspaceId, workspaceId))
      .orderBy(asc(documentConfirmRounds.createdAt), asc(documentConfirmRounds.id)),
    db
      .select()
      .from(documentConfirmPeople)
      .where(eq(documentConfirmPeople.workspaceId, workspaceId))
      .orderBy(asc(documentConfirmPeople.roundId), asc(documentConfirmPeople.userId)),
  ]);
  const kept = rounds.filter((round) => docIds.has(round.documentId));
  const keptIds = new Set(kept.map((round) => round.id));
  return {
    'document-confirm-rounds.jsonl': kept,
    'document-confirm-people.jsonl': people.filter((person) => keptIds.has(person.roundId)),
  };
}
