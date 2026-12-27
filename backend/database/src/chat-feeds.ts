import { type ChatEvent, chatEventFor, chatEventsOf } from '@robis/shared';
import { and, arrayOverlaps, eq, lt } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { enqueue } from './queue.ts';
import { chatFeeds, chatLinkRequests, comments, issues } from './schema.ts';

/**
 * Board news to Slack and Discord (`chat-bridge.ts`): an audited change a
 * board's feed listens for is queued for the worker in the same transaction
 * as the change, so a rolled-back change posts nothing. The worker reads
 * what to say when it posts, and checks the feed is still on.
 */

export const CHAT_POST_JOB = 'chat.post';
export type ChatPostJob = { feedId: string; eventId: string; kind: ChatEvent };

/** Tries before a post is given up: Slack and Discord are either up or the address is gone. */
const CHAT_POST_ATTEMPTS = 4;

function payloadOf(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The board an issue or comment event happened on; null once it is gone. */
async function boardOf(
  tx: Executor,
  event: { workspaceId: string; entityType: string; entityId: string },
  payload: Record<string, unknown> | null,
): Promise<string | null> {
  let issueId: string | null = null;
  if (event.entityType === 'issue') issueId = event.entityId;
  else if (event.entityType === 'comment') {
    const named = typeof payload?.issueId === 'string' ? payload.issueId : null;
    if (named) issueId = named;
    else {
      const [comment] = await tx
        .select({ issueId: comments.issueId })
        .from(comments)
        .where(and(eq(comments.id, event.entityId), eq(comments.workspaceId, event.workspaceId)));
      issueId = comment?.issueId ?? null;
    }
  }
  if (!issueId) return null;
  const [issue] = await tx
    .select({ projectId: issues.projectId })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, event.workspaceId)));
  return issue?.projectId ?? null;
}

export async function queueChatPosts(
  tx: Executor,
  event: {
    id: string;
    workspaceId: string;
    eventType: string;
    entityType: string;
    entityId: string;
    payload: string;
  },
): Promise<void> {
  const payload = payloadOf(event.payload);
  const kinds = chatEventsOf(event.eventType, payload);
  if (kinds.length === 0) return;
  // The workspace's feeds first: most have none, and then nothing more is read.
  const listening = await tx
    .select({ id: chatFeeds.id, projectId: chatFeeds.projectId, events: chatFeeds.events })
    .from(chatFeeds)
    .where(
      and(
        eq(chatFeeds.workspaceId, event.workspaceId),
        eq(chatFeeds.enabled, true),
        arrayOverlaps(chatFeeds.events, kinds),
      ),
    );
  if (listening.length === 0) return;
  const projectId = await boardOf(tx, event, payload);
  if (!projectId) return;
  for (const feed of listening) {
    if (feed.projectId !== projectId) continue;
    const kind = chatEventFor(kinds, feed.events);
    if (!kind) continue;
    const job: ChatPostJob = { feedId: feed.id, eventId: event.id, kind };
    await enqueue(tx, CHAT_POST_JOB, job, { maxAttempts: CHAT_POST_ATTEMPTS });
  }
}

/**
 * Links `/robis link` made that nobody confirmed in their ten minutes, and
 * the Slack or Discord name kept beside each: gone within the hour, by the
 * worker's sweep, rather than waiting for someone to ask for another link.
 */
export async function pruneExpiredChatLinks(db: Executor, now: Date = new Date()): Promise<void> {
  await db.delete(chatLinkRequests).where(lt(chatLinkRequests.expiresAt, now));
}
