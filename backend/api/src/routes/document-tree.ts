import { documents, documentVisibleTo, holdLock, type Tx } from '@robis/database';
import { DOCUMENT_DEPTH_MAX, draftNestingAllowed } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Pages inside pages: a document may sit inside another in the same
 * workspace, never inside itself or one of its own pages, and at most
 * DOCUMENT_DEPTH_MAX levels deep counting the pages it brings with it.
 * Every change of parent takes the workspace's document-tree lock first,
 * so two moves at once cannot make a loop that neither would alone. The
 * parent must be one the person can see, and a page inside a draft is a
 * draft too. A page takes its parent's board (private boards): a page
 * under a board's document is that board's, so it is read by whoever may
 * read the board, never by more.
 */

type ParentCheck = {
  workspaceId: string;
  /** Null while the document is still being made: it has no pages yet. */
  documentId: string | null;
  parentId: string;
  /** Who is placing it: someone else's draft is no parent for them. */
  viewerId: string;
  /** Whether the document being placed is a draft. */
  draft: boolean;
};

/** The parent a document may go in: its title, for the audit trail, and its board. */
export type ParentPlace = { title: string; projectId: string | null };

/**
 * Check `parentId` may hold `documentId`, in the caller's transaction. The
 * parent row is held until the transaction ends, so it cannot be deleted
 * between the check and the write.
 */
export async function assertDocumentParentAllowed(
  tx: Tx,
  check: ParentCheck,
): Promise<ParentPlace> {
  const { workspaceId, documentId, parentId, viewerId, draft } = check;
  await holdLock(tx, `doc-tree:${workspaceId}`);
  if (parentId === documentId) {
    throw ApiError.badRequest('A document cannot sit inside itself', 'parent_self');
  }

  const [parent] = await tx
    .select({ title: documents.title, draft: documents.draft, projectId: documents.projectId })
    .from(documents)
    .where(
      and(
        eq(documents.id, parentId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(viewerId),
      ),
    )
    .for('share');
  if (!parent) throw ApiError.badRequest('The parent is not a document here', 'bad_parent');
  if (!draftNestingAllowed({ draft }, parent)) {
    throw ApiError.badRequest(
      'Only a draft goes inside a draft: publish that one first',
      'parent_is_draft',
    );
  }

  const up = await walkUp(tx, check);
  if (up.cycle) {
    throw ApiError.badRequest('That document is already inside this one', 'parent_cycle');
  }
  const height = documentId ? await heightOf(tx, workspaceId, documentId) : 1;
  if (!up.rooted || up.level + height > DOCUMENT_DEPTH_MAX) {
    throw ApiError.badRequest(
      `Documents go at most ${DOCUMENT_DEPTH_MAX} levels deep`,
      'parent_too_deep',
    );
  }
  return { title: parent.title, projectId: parent.projectId };
}

/** A page on one board cannot go inside a document of another. */
export const boardMismatch = () =>
  ApiError.badRequest(
    'A page goes on its parent’s board: this one is on another',
    'board_mismatch',
  );

/**
 * Give a moved document, and every page inside it, its new parent's board.
 * Pages already on another board cannot follow it there: refused, so no
 * page of one board ends up read through another's. In the caller's
 * transaction, under the tree lock the parent check took.
 */
export async function settleBoard(
  tx: Tx,
  {
    workspaceId,
    documentId,
    board,
  }: { workspaceId: string; documentId: string; board: string | null },
) {
  if (!board) return;
  const [found] = await tx.execute<{ other: boolean }>(sql`
    with recursive down(id) as (
      select id from documents where id = ${documentId} and workspace_id = ${workspaceId}
      union
      select d.id from documents d join down on d.parent_id = down.id
       where d.workspace_id = ${workspaceId}
    )
    select exists (
      select 1 from documents d join down on d.id = down.id
       where d.project_id is not null and d.project_id <> ${board}
    ) as other
  `);
  if (found?.other) throw boardMismatch();
  await tx.execute(sql`
    with recursive down(id) as (
      select id from documents where id = ${documentId} and workspace_id = ${workspaceId}
      union
      select d.id from documents d join down on d.parent_id = down.id
       where d.workspace_id = ${workspaceId}
    )
    update documents set project_id = ${board}
     where id in (select id from down) and project_id is null
  `);
}

/**
 * Walk up from the would-be parent, a level past the limit at most:
 * meeting the document itself means the parent is one of its own pages,
 * and `level` is how deep the parent sits (1 at the top level).
 */
async function walkUp(tx: Tx, { workspaceId, documentId, parentId }: ParentCheck) {
  const [walk] = await tx.execute<{ cycle: boolean; rooted: boolean; level: number }>(sql`
    with recursive up(id, parent_id, depth) as (
      select id, parent_id, 1 from documents where id = ${parentId} and workspace_id = ${workspaceId}
      union all
      select d.id, d.parent_id, up.depth + 1
        from documents d join up on d.id = up.parent_id
       where up.depth <= ${DOCUMENT_DEPTH_MAX}
    )
    select exists (select 1 from up where id = ${documentId ?? null}::uuid) as cycle,
           exists (select 1 from up where parent_id is null) as rooted,
           coalesce(max(depth), 0)::int as level
      from up
  `);
  return {
    cycle: Boolean(walk?.cycle),
    rooted: Boolean(walk?.rooted),
    level: Number(walk?.level ?? 0),
  };
}

/** How many levels a document and the pages inside it span: 1 with none inside. */
async function heightOf(tx: Tx, workspaceId: string, documentId: string): Promise<number> {
  const [walk] = await tx.execute<{ height: number }>(sql`
    with recursive down(id, depth) as (
      select id, 1 from documents where id = ${documentId} and workspace_id = ${workspaceId}
      union all
      select d.id, down.depth + 1
        from documents d join down on d.parent_id = down.id
       where down.depth <= ${DOCUMENT_DEPTH_MAX}
    )
    select coalesce(max(depth), 1)::int as height from down
  `);
  return Number(walk?.height ?? 1);
}
