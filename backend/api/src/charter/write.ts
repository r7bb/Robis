import {
  type AuditActor,
  charterAgreements,
  charterOf,
  recordAudit,
  type Tx,
  workspaceCharters,
} from '@robis/database';
import { agreementIsCurrent } from '@robis/shared';
import { and, eq } from 'drizzle-orm';

/**
 * The team charter's writes (D4), shared by its routes and the demo data:
 * choosing a document as the charter, and a person agreeing to its words.
 * Each runs inside the caller's transaction, with its audit event. The
 * callers check the document and who may act; these only write.
 */

/** A document as the charter writes name it. */
export type CharterDocument = { id: string; title: string; projectId: string | null };

/**
 * Make this document the workspace's charter, at this version of its
 * words. Says whether it changed: choosing the charter already chosen
 * changes nothing. The team is asked to agree after the caller commits.
 */
export async function chooseCharter(
  tx: Tx,
  actor: AuditActor & { id: string },
  workspaceId: string,
  doc: CharterDocument,
  version: string,
): Promise<boolean> {
  const before = await charterOf(tx, workspaceId);
  if (before?.documentId === doc.id) return false;
  const now = new Date();
  const values = {
    documentId: doc.id,
    chosenBy: actor.id,
    chosenAt: now,
    askedVersion: version,
    askedAt: now,
    checkedAt: now,
  };
  await tx
    .insert(workspaceCharters)
    .values({ workspaceId, ...values })
    .onConflictDoUpdate({ target: workspaceCharters.workspaceId, set: values });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'document',
    entityId: doc.id,
    eventType: 'charter.chosen',
    payload: {
      title: doc.title,
      projectId: doc.projectId,
      version,
      ...(before ? { replaces: before.documentId } : {}),
    },
  });
  return true;
}

/**
 * This person agrees to the charter's words at this version. Already
 * agreed to these words: nothing new to record.
 */
export async function agreeToCharter(
  tx: Tx,
  actor: AuditActor & { id: string },
  workspaceId: string,
  doc: CharterDocument,
  version: string,
) {
  const [mine] = await tx
    .select({ version: charterAgreements.documentVersion })
    .from(charterAgreements)
    .where(
      and(
        eq(charterAgreements.documentId, doc.id),
        eq(charterAgreements.userId, actor.id),
        eq(charterAgreements.workspaceId, workspaceId),
      ),
    );
  if (agreementIsCurrent(mine?.version, version)) return;
  const agreedAt = new Date();
  await tx
    .insert(charterAgreements)
    .values({ workspaceId, documentId: doc.id, userId: actor.id, documentVersion: version })
    .onConflictDoUpdate({
      target: [charterAgreements.documentId, charterAgreements.userId],
      set: { documentVersion: version, agreedAt },
    });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'document',
    entityId: doc.id,
    eventType: 'charter.agreed',
    payload: {
      title: doc.title,
      projectId: doc.projectId,
      version,
      ...(mine ? { again: true } : {}),
    },
  });
}
