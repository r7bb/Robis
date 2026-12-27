import { chatIdentities, type Executor } from '@robis/database';
import { and, eq } from 'drizzle-orm';

/**
 * Someone leaving a workspace, or removed from it: their Slack and Discord
 * accounts are no longer linked to them there. Personal data, so it goes
 * with the membership rather than waiting to be noticed.
 */
export async function forgetChatLinks(tx: Executor, workspaceId: string, userId: string) {
  await tx
    .delete(chatIdentities)
    .where(and(eq(chatIdentities.workspaceId, workspaceId), eq(chatIdentities.userId, userId)));
}
