import {
  boardWatchers,
  charterAgreements,
  courseConsents,
  decisionFollows,
  documentWatchers,
  type Executor,
} from '@robis/database';
import { and, eq } from 'drizzle-orm';

/**
 * Someone who leaves a workspace, or is removed from it, stops watching its
 * boards and following its documents and decisions: a watch left behind
 * would wake again, unseen, if they came back. Their agreement to its team
 * charter goes too: it is theirs, and says nothing once they are not in
 * the team (the trail keeps the `charter.agreed` event). So does their
 * answer to course mode: asked again if they come back.
 */
export async function forgetWatches(tx: Executor, workspaceId: string, userId: string) {
  await tx
    .delete(boardWatchers)
    .where(and(eq(boardWatchers.workspaceId, workspaceId), eq(boardWatchers.userId, userId)));
  await tx
    .delete(documentWatchers)
    .where(and(eq(documentWatchers.workspaceId, workspaceId), eq(documentWatchers.userId, userId)));
  await tx
    .delete(decisionFollows)
    .where(and(eq(decisionFollows.workspaceId, workspaceId), eq(decisionFollows.userId, userId)));
  await tx
    .delete(charterAgreements)
    .where(
      and(eq(charterAgreements.workspaceId, workspaceId), eq(charterAgreements.userId, userId)),
    );
  await tx
    .delete(courseConsents)
    .where(and(eq(courseConsents.workspaceId, workspaceId), eq(courseConsents.userId, userId)));
}
