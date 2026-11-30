import { PUBLIC_PAGE_TOKEN } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { recordAudit } from './audit.ts';
import type { Database, Tx } from './index.ts';
import { releasePublications, releases, workspaces } from './schema.ts';

/** The page's token, from its whole address, its path, or the token alone. */
export function publicPageToken(address: string): string | null {
  const found = /([A-Za-z0-9_-]{43})\/?(?:[?#].*)?$/.exec(address.trim());
  const token = found?.[1] ?? null;
  return token && PUBLIC_PAGE_TOKEN.test(token) ? token : null;
}

/**
 * Take a public release page down from the operator's side, without the
 * workspace: for a page reported as abuse. The row goes, so the address
 * answers not found at once, and the workspace's trail says Robis did it.
 * A workspace's public changelog address is taken down the same way. What
 * was taken down, for the operator's record; null if no page has it.
 */
export async function takeDownPublicPage(
  db: Database,
  address: string,
): Promise<{ releaseName: string; workspaceName: string } | null> {
  const token = publicPageToken(address);
  if (!token) return null;
  return db.transaction(async (tx) => {
    const [page] = await tx
      .select({
        releaseId: releasePublications.releaseId,
        workspaceId: releasePublications.workspaceId,
        releaseName: releases.name,
        workspaceName: workspaces.name,
      })
      .from(releasePublications)
      .innerJoin(releases, eq(releases.id, releasePublications.releaseId))
      .innerJoin(workspaces, eq(workspaces.id, releasePublications.workspaceId))
      .where(eq(releasePublications.token, token))
      .for('update', { of: releasePublications });
    if (!page) return takeDownChangelog(tx, token);
    await tx.delete(releasePublications).where(eq(releasePublications.releaseId, page.releaseId));
    await recordAudit(
      tx,
      { id: null, kind: 'system' },
      {
        workspaceId: page.workspaceId,
        entityType: 'release',
        entityId: page.releaseId,
        eventType: 'release.taken_down',
        payload: { name: page.releaseName },
      },
    );
    return { releaseName: page.releaseName, workspaceName: page.workspaceName };
  });
}

/** A workspace's public changelog by its token, taken down the same way; null when none has it. */
async function takeDownChangelog(tx: Tx, token: string) {
  const [workspace] = await tx
    .update(workspaces)
    .set({ changelogToken: null })
    .where(eq(workspaces.changelogToken, token))
    .returning({ id: workspaces.id, name: workspaces.name });
  if (!workspace) return null;
  await recordAudit(
    tx,
    { id: null, kind: 'system' },
    {
      workspaceId: workspace.id,
      entityType: 'workspace',
      entityId: workspace.id,
      eventType: 'workspace.changelog_taken_down',
    },
  );
  return { releaseName: 'the public changelog', workspaceName: workspace.name };
}
