import {
  type AuditActor,
  recordAudit,
  retroCards,
  retros,
  retroVotes,
  type Tx,
} from '@robis/database';
import { type RetroColumn, type RetroSubjectKind, retroDecisionTitle } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { proposeDecision, type Writer } from '../decisions/write.ts';

/**
 * Writes to a retrospective that the routes and the demo data share, in
 * the caller's transaction. Who may make each, whether it is closed and
 * how many cards it holds are the caller's to check first.
 */

type RetroRow = typeof retros.$inferSelect;

/** Who an audit entry is about. Each payload names the board, so a private one's entries stay its people's. */
export const aboutRetro = (retro: Pick<RetroRow, 'id' | 'workspaceId'>) => ({
  workspaceId: retro.workspaceId,
  entityType: 'retro',
  entityId: retro.id,
});

/**
 * Start a retrospective on a cycle or milestone of the board, named for the
 * trail; null when that one has a retrospective already.
 */
export async function startRetro(
  tx: Tx,
  actor: AuditActor & { id: string },
  start: {
    workspaceId: string;
    projectId: string;
    subjectKind: RetroSubjectKind;
    subjectId: string;
    /** The cycle's or milestone's name. */
    name: string;
  },
): Promise<RetroRow | null> {
  const { workspaceId, projectId, subjectKind, subjectId, name } = start;
  const [made] = await tx
    .insert(retros)
    .values({
      workspaceId,
      projectId,
      cycleId: subjectKind === 'cycle' ? subjectId : null,
      milestoneId: subjectKind === 'milestone' ? subjectId : null,
      createdBy: actor.id,
    })
    .onConflictDoNothing()
    .returning();
  if (!made) return null;
  await recordAudit(tx, actor, {
    ...aboutRetro(made),
    eventType: 'retro.started',
    payload: { projectId, kind: subjectKind, name },
  });
  return made;
}

/** A card on the retrospective, by `authorId`, written now unless `createdAt` says when. Returns its id. */
export async function addRetroCard(
  tx: Tx,
  card: {
    workspaceId: string;
    retroId: string;
    column: RetroColumn;
    body: string;
    authorId: string;
    createdAt?: Date;
  },
): Promise<string> {
  const [made] = await tx.insert(retroCards).values(card).returning({ id: retroCards.id });
  return made!.id;
}

/** A +1 on a card, once per person: a second is the first. */
export async function voteOnCard(
  tx: Tx,
  vote: { workspaceId: string; cardId: string; userId: string },
) {
  await tx.insert(retroVotes).values(vote).onConflictDoNothing();
}

/**
 * The card proposed as a decision on the retrospective's board, owned by
 * whoever turns it, linked to the card. Returns the decision's id.
 */
export async function retroCardToDecision(
  tx: Tx,
  writer: Writer,
  retro: Pick<RetroRow, 'id' | 'workspaceId' | 'projectId'>,
  card: { id: string; body: string },
): Promise<string> {
  const { workspaceId } = retro;
  const decisionId = await proposeDecision(tx, workspaceId, writer, {
    title: retroDecisionTitle(card.body),
    statement: card.body,
    ownerId: writer.reader.id,
    projectId: retro.projectId,
  });
  await tx
    .update(retroCards)
    .set({ decisionId })
    .where(and(eq(retroCards.id, card.id), eq(retroCards.workspaceId, workspaceId)));
  await recordAudit(tx, writer.actor, {
    ...aboutRetro(retro),
    eventType: 'retro.card_to_decision',
    payload: { projectId: retro.projectId, decisionId },
  });
  return decisionId;
}
