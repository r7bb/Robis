import { and, eq, or, type SQL } from 'drizzle-orm';
import { boardVisibleTo } from './board-access.ts';
import type { Executor } from './index.ts';
import { documents } from './schema.ts';

/**
 * Private drafts: a document started as "Only me" is its writer's alone
 * until they publish it. Every read of `documents` on someone's behalf adds
 * this condition, so a draft is not listed, opened, searched, joined live,
 * read back in its history or commented on by anyone else, an admin or
 * owner included. The same goes for a document on a private board
 * (`board-access.ts`) for anyone not on the board. The reader may be a
 * column (qualified with its table) to ask it of each row's own person.
 */
export function documentVisibleTo(userId: string | SQL): SQL {
  return and(
    or(eq(documents.draft, false), eq(documents.createdBy, userId)),
    // A document kept on a private board is that board's: read only by its people.
    boardVisibleTo(userId, documents.projectId),
  )!;
}

/**
 * Delete a person's drafts: in one workspace when they leave it or are
 * removed, or everywhere (no workspace) when their account goes. Nobody
 * else could ever read them, so nothing is left behind for anyone. Their
 * history and edit log go with them by cascade; pages inside a draft are
 * drafts of theirs too, and go in the same delete.
 */
export async function forgetDrafts(
  tx: Executor,
  userId: string,
  workspaceId: string | null,
): Promise<number> {
  const gone = await tx
    .delete(documents)
    .where(
      and(
        eq(documents.createdBy, userId),
        eq(documents.draft, true),
        workspaceId ? eq(documents.workspaceId, workspaceId) : undefined,
      ),
    )
    .returning({ id: documents.id });
  return gone.length;
}
