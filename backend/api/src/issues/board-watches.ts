import { boardWatchers, documentWatchers, type Executor } from '@robis/database';
import { and, eq } from 'drizzle-orm';

/**
 * Someone who leaves a workspace, or is removed from it, stops watching its
 * boards and following its documents: a watch left behind would wake
 * again, unseen, if they came back.
 */
export async function forgetWatches(tx: Executor, workspaceId: string, userId: string) {
  await tx
    .delete(boardWatchers)
    .where(and(eq(boardWatchers.workspaceId, workspaceId), eq(boardWatchers.userId, userId)));
  await tx
    .delete(documentWatchers)
    .where(and(eq(documentWatchers.workspaceId, workspaceId), eq(documentWatchers.userId, userId)));
}
