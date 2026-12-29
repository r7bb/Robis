import { eq } from 'drizzle-orm';
import { queueDirectImagePurge } from './direct.ts';
import {
  queueAttachmentPurge,
  queueExportPurge,
  queueMessageImagePurge,
  queuePostPhotoPurge,
  queueReceiptPurge,
  queueTrashedFilePurge,
} from './files.ts';
import type { Tx } from './index.ts';
import { queueCoverPurge } from './profiles.ts';
import {
  attachments,
  directMessages,
  messages,
  posts,
  reimbursementReceipts,
  stories,
  trashedIssues,
  workspaceMembers,
  workspaces,
} from './schema.ts';
import { queueStoryPurge } from './stories.ts';

/**
 * Delete a workspace and queue every file it holds for removal from
 * storage. Projects, issues, comments, memberships and the audit trail go
 * with the row via ON DELETE CASCADE; the files are not rows, so each kind
 * is queued first, inside the same transaction, or a rolled-back delete
 * would leave purges queued for files still in use.
 */
export async function removeWorkspace(tx: Tx, workspaceId: string): Promise<void> {
  await queueAttachmentPurge(tx, eq(attachments.workspaceId, workspaceId));
  await queueTrashedFilePurge(tx, eq(trashedIssues.workspaceId, workspaceId));
  await queueStoryPurge(tx, eq(stories.workspaceId, workspaceId));
  await queueCoverPurge(tx, eq(workspaceMembers.workspaceId, workspaceId));
  await queueMessageImagePurge(tx, eq(messages.workspaceId, workspaceId));
  await queueDirectImagePurge(tx, eq(directMessages.workspaceId, workspaceId));
  await queuePostPhotoPurge(tx, eq(posts.workspaceId, workspaceId));
  await queueExportPurge(tx, workspaceId);
  await queueReceiptPurge(tx, eq(reimbursementReceipts.workspaceId, workspaceId));
  await tx.delete(workspaces).where(eq(workspaces.id, workspaceId));
}
