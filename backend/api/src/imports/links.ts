import { issueBlocks, issueImports, issueRelations, issues, type Tx } from '@robis/database';
import { BLOCKERS_MAX, RELATED_MAX } from '@robis/shared';
import { and, count, eq, inArray, isNull, or } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { waitsOn } from '../routes/issue-blocks.ts';
import { assertParentAllowed } from '../routes/issue-tree.ts';
import type { ImportedIssue } from './model.ts';

/**
 * After a tracker's issues are on the board: the links between them, where
 * both ends came in (now or by an earlier run of the same import). A
 * sub-issue gets its parent while it has none; "blocks" and "relates to"
 * are added once. Each follows the board's own rules: a link that would
 * make a loop, go too deep or pass the most an issue has is left out,
 * never forced. Running it again adds nothing new.
 */

/** Keys looked up at once, well inside Postgres's limit on bound values. */
const KEYS_AT_ONCE = 2000;

type At = { workspaceId: string; projectId: string; userId: string };

/** This project's issues by their key in the source. */
async function idsByKey(tx: Tx, projectId: string, keys: string[]) {
  const ids = new Map<string, string>();
  for (let at = 0; at < keys.length; at += KEYS_AT_ONCE) {
    const rows = await tx
      .select({ key: issueImports.sourceKey, id: issueImports.issueId })
      .from(issueImports)
      .where(
        and(
          eq(issueImports.projectId, projectId),
          inArray(issueImports.sourceKey, keys.slice(at, at + KEYS_AT_ONCE)),
        ),
      );
    for (const row of rows) ids.set(row.key, row.id);
  }
  return ids;
}

async function linkParent(tx: Tx, at: At, childId: string, parentId: string) {
  const [child] = await tx
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(eq(issues.id, childId), eq(issues.workspaceId, at.workspaceId), isNull(issues.parentId)),
    );
  if (!child) return false;
  try {
    await assertParentAllowed(tx, {
      workspaceId: at.workspaceId,
      projectId: at.projectId,
      issueId: childId,
      parentId,
    });
  } catch (error) {
    // Refused by the board's rules (a loop, too deep): left without a parent.
    if (error instanceof ApiError) return false;
    throw error;
  }
  await tx
    .update(issues)
    .set({ parentId })
    .where(and(eq(issues.id, childId), eq(issues.workspaceId, at.workspaceId)));
  return true;
}

async function linkBlock(tx: Tx, at: At, blockerId: string, blockedId: string) {
  if (blockerId === blockedId) return false;
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(issueBlocks)
    .where(eq(issueBlocks.blockedId, blockedId));
  // A loop (the blocker already waits on this one) or a full list is left out.
  if (n >= BLOCKERS_MAX || (await waitsOn(tx, blockerId, blockedId))) return false;
  const made = await tx
    .insert(issueBlocks)
    .values({ blockerId, blockedId, workspaceId: at.workspaceId, createdBy: at.userId })
    .onConflictDoNothing()
    .returning({ id: issueBlocks.blockerId });
  return made.length > 0;
}

async function linkRelated(tx: Tx, at: At, oneId: string, otherId: string) {
  if (oneId === otherId) return false;
  const [lowId, highId] = oneId < otherId ? [oneId, otherId] : [otherId, oneId];
  const relatedTo = async (id: string) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(issueRelations)
      .where(or(eq(issueRelations.lowId, id), eq(issueRelations.highId, id)));
    return n;
  };
  if ((await relatedTo(lowId)) >= RELATED_MAX || (await relatedTo(highId)) >= RELATED_MAX) {
    return false;
  }
  const made = await tx
    .insert(issueRelations)
    .values({ lowId, highId, workspaceId: at.workspaceId, createdBy: at.userId })
    .onConflictDoNothing()
    .returning({ id: issueRelations.lowId });
  return made.length > 0;
}

/** Link what came in; how many links were made. */
export async function linkImported(tx: Tx, at: At, brought: readonly ImportedIssue[]) {
  const keys = new Set<string>();
  for (const issue of brought) {
    if (!issue.parentKey && !issue.blocksKeys?.length && !issue.relatedKeys?.length) continue;
    keys.add(issue.key);
    if (issue.parentKey) keys.add(issue.parentKey);
    for (const key of [...(issue.blocksKeys ?? []), ...(issue.relatedKeys ?? [])]) keys.add(key);
  }
  if (keys.size === 0) return 0;
  const ids = await idsByKey(tx, at.projectId, [...keys]);
  let linked = 0;
  for (const issue of brought) {
    const id = ids.get(issue.key);
    if (!id) continue;
    const parentId = issue.parentKey ? ids.get(issue.parentKey) : undefined;
    if (parentId && (await linkParent(tx, at, id, parentId))) linked++;
    for (const key of issue.blocksKeys ?? []) {
      const other = ids.get(key);
      if (other && (await linkBlock(tx, at, id, other))) linked++;
    }
    for (const key of issue.relatedKeys ?? []) {
      const other = ids.get(key);
      if (other && (await linkRelated(tx, at, id, other))) linked++;
    }
  }
  return linked;
}
