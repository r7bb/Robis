import { type Executor, publishedProofs, workspaces } from '@robis/database';
import { proofPathOf } from '@robis/shared';
import { desc, eq } from 'drizzle-orm';

/** Far more pages than anyone publishes; a bound all the same. */
const ROWS_MAX = 1_000;

/**
 * A person's proof of work pages in their own copy: where each is or was,
 * for which period, and whether it is still up. Never the signed summary:
 * the page and its file hold that.
 */
export async function proofPagesOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      slug: publishedProofs.slug,
      from: publishedProofs.periodFrom,
      to: publishedProofs.periodTo,
      publishedAt: publishedProofs.publishedAt,
      takenDownAt: publishedProofs.unpublishedAt,
    })
    .from(publishedProofs)
    .innerJoin(workspaces, eq(workspaces.id, publishedProofs.workspaceId))
    .where(eq(publishedProofs.userId, userId))
    .orderBy(desc(publishedProofs.publishedAt))
    .limit(ROWS_MAX);
  return rows.map(({ slug, ...row }) => ({
    ...row,
    path: proofPathOf(slug),
    live: row.takenDownAt === null,
  }));
}
