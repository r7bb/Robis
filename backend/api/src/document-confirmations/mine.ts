import {
  type Database,
  documentConfirmPeople,
  documentConfirmRounds,
  documents,
  documentVisibleTo,
  memberNow,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { MY_CONFIRMS_SHOWN, toConfirmOrder } from '@robis/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

type Reader = { id: string; hasTwoFactor: boolean };

/** Asked of the reader and not confirmed, on a document they may open, where they may look. */
const stillToConfirm = (user: Reader) =>
  and(
    eq(documentConfirmPeople.userId, user.id),
    isNull(documentConfirmPeople.confirmedAt),
    documentVisibleTo(user.id),
    user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
  );

/**
 * Your day's "To confirm": the documents asked of you in an open round
 * that you have not confirmed, in every workspace you are in today (not
 * where two-factor is required until you have it), and only those you may
 * still open. The soonest due first, then the longest asked.
 */
export async function myToConfirm(db: Database, user: Reader) {
  const rows = await db
    .select({
      roundId: documentConfirmRounds.id,
      documentId: documents.id,
      title: documents.title,
      workspaceId: documents.workspaceId,
      workspaceName: workspaces.name,
      askedByName: users.name,
      askedAt: documentConfirmRounds.createdAt,
      dueOn: documentConfirmRounds.dueOn,
    })
    .from(documentConfirmPeople)
    .innerJoin(
      documentConfirmRounds,
      and(
        eq(documentConfirmRounds.id, documentConfirmPeople.roundId),
        isNull(documentConfirmRounds.closedAt),
      ),
    )
    .innerJoin(
      documents,
      and(
        eq(documents.id, documentConfirmRounds.documentId),
        eq(documents.workspaceId, documentConfirmRounds.workspaceId),
      ),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, documents.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, documents.workspaceId))
    .leftJoin(users, eq(users.id, documentConfirmRounds.askedBy))
    .where(stillToConfirm(user))
    .orderBy(
      sql`${documentConfirmRounds.dueOn} asc nulls last`,
      asc(documentConfirmRounds.createdAt),
    )
    .limit(MY_CONFIRMS_SHOWN);
  return toConfirmOrder(rows);
}
