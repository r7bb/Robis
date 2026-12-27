import { type Executor, githubLinks, issuePullRequests } from '@robis/database';
import { and, desc, eq, gt, max, type SQL, sql } from 'drizzle-orm';

/**
 * The repositories that belong to a workspace's GitHub connection: those
 * GitHub's signed webhook has told it about, while it is connected. Robis
 * keeps no list of them apart from the pull requests the webhook linked,
 * each with GitHub's own last-changed time; a row Robis wrote itself, with
 * no word from GitHub, carries `NOT_FROM_GITHUB` instead and vouches for
 * nothing.
 */

/** The time on a pull request row that no delivery from GitHub has touched. */
export const NOT_FROM_GITHUB = new Date(0);

function vouchedFor(db: Executor, workspaceId: string, where?: SQL) {
  return db
    .select({ repo: issuePullRequests.repo, latest: max(issuePullRequests.githubUpdatedAt) })
    .from(issuePullRequests)
    .innerJoin(githubLinks, eq(githubLinks.workspaceId, issuePullRequests.workspaceId))
    .where(
      and(
        eq(issuePullRequests.workspaceId, workspaceId),
        gt(issuePullRequests.githubUpdatedAt, NOT_FROM_GITHUB),
        where,
      ),
    )
    .groupBy(issuePullRequests.repo);
}

/** The connected repositories, `owner/name`, the most recently active first. */
export async function connectedRepositories(
  db: Executor,
  workspaceId: string,
  limit: number,
): Promise<string[]> {
  const rows = await vouchedFor(db, workspaceId)
    .orderBy(desc(max(issuePullRequests.githubUpdatedAt)))
    .limit(limit);
  return rows.map((row) => row.repo);
}

/**
 * The repository's name as GitHub gave it, when it is one of the
 * connected ones (GitHub reads names without regard to case); null when
 * it is not, or the workspace is not connected.
 */
export async function connectedRepository(
  db: Executor,
  workspaceId: string,
  repo: string,
): Promise<string | null> {
  const [row] = await vouchedFor(
    db,
    workspaceId,
    sql`lower(${issuePullRequests.repo}) = lower(${repo})`,
  ).limit(1);
  return row?.repo ?? null;
}
