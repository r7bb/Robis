import { documents, holdLock, type Tx } from '@robis/database';
import { DOCUMENT_DEPTH_MAX } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Pages inside pages: a document may sit inside another in the same
 * workspace, never inside itself or one of its own pages, and at most
 * DOCUMENT_DEPTH_MAX levels deep counting the pages it brings with it.
 * Every change of parent takes the workspace's document-tree lock first,
 * so two moves at once cannot make a loop that neither would alone.
 */

type ParentCheck = {
  workspaceId: string;
  /** Null while the document is still being made: it has no pages yet. */
  documentId: string | null;
  parentId: string;
};

/**
 * Check `parentId` may hold `documentId`, in the caller's transaction. The
 * parent row is held until the transaction ends, so it cannot be deleted
 * between the check and the write. Answers with the parent's title, for
 * the audit trail.
 */
export async function assertDocumentParentAllowed(tx: Tx, check: ParentCheck): Promise<string> {
  const { workspaceId, documentId, parentId } = check;
  await holdLock(tx, `doc-tree:${workspaceId}`);
  if (parentId === documentId) {
    throw ApiError.badRequest('A document cannot sit inside itself', 'parent_self');
  }

  const [parent] = await tx
    .select({ title: documents.title })
    .from(documents)
    .where(and(eq(documents.id, parentId), eq(documents.workspaceId, workspaceId)))
    .for('share');
  if (!parent) throw ApiError.badRequest('The parent is not a document here', 'bad_parent');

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
  return parent.title;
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
