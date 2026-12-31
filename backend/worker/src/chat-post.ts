import {
  auditEvents,
  CHAT_POST_JOB,
  type ChatPostJob,
  chatFeeds,
  comments,
  type Database,
  issues,
  mayReadBoard,
  memberNow,
  projects,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  CHAT_EVENTS,
  type ChatEvent,
  type ChatProvider,
  can,
  isChatWebhookUrl,
  plainWords,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { type ChatPostFacts, chatMessage, statusLabel } from './chat-messages.ts';
import type { Handlers, JobHandler } from './runner.ts';
import { refusalFor } from './webhook.ts';

/**
 * A board's news, posted to Slack or Discord (`chat-bridge.ts`). Checked
 * again at every attempt, as a workspace webhook is: the feed still on, the
 * admin who made it still able to read what is posted, the address still
 * Slack's or Discord's own and resolving outside any private network. No
 * redirect is followed; five seconds, then the job is tried again, but only
 * when Slack or Discord was down or busy: an address they no longer know is
 * noted on the feed for the admin and not tried again. A note never holds
 * the address.
 */

const TIMEOUT_MS = 5_000;

type Feed = typeof chatFeeds.$inferSelect;
type Event = Pick<
  typeof auditEvents.$inferSelect,
  'id' | 'workspaceId' | 'entityType' | 'entityId' | 'actorId' | 'payload' | 'createdAt'
>;

type Options = {
  webOrigin: string;
  refuse?: (url: string) => Promise<string | null>;
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
};

const isChatEvent = (value: unknown): value is ChatEvent =>
  typeof value === 'string' && (CHAT_EVENTS as readonly string[]).includes(value);

function payloadOf(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function note(db: Database, feedId: string, fields: Partial<Feed>) {
  await db.update(chatFeeds).set(fields).where(eq(chatFeeds.id, feedId));
}

/** Whether whoever made the feed can still read what it would post, board and all. */
async function makerMayRead(db: Database, feed: Feed, kind: ChatEvent): Promise<boolean> {
  if (!feed.createdBy) return false;
  const [maker] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, feed.workspaceId),
        eq(workspaceMembers.userId, feed.createdBy),
        memberNow(),
      ),
    );
  if (!maker || !can(maker.role, 'issue:read')) return false;
  if (kind === 'comment' && !can(maker.role, 'comment:read')) return false;
  // A private board speaks in chat only while its feed's maker is still on it
  // (board-access.ts): nobody off it chose to let it be read there.
  return mayReadBoard(db, feed.workspaceId, feed.projectId, feed.createdBy);
}

/** A comment's issue and words, in the event's workspace; null once deleted. */
async function commentOf(db: Database, event: Event) {
  const [row] = await db
    .select({ issueId: comments.issueId, body: comments.body })
    .from(comments)
    .where(and(eq(comments.id, event.entityId), eq(comments.workspaceId, event.workspaceId)));
  return row ?? null;
}

/** Everything a post says, read now; null when there is nothing left to post about. */
async function factsOf(
  db: Database,
  webOrigin: string,
  feed: Feed,
  event: Event,
  kind: ChatEvent,
): Promise<ChatPostFacts | null> {
  const comment = event.entityType === 'comment' ? await commentOf(db, event) : null;
  if (event.entityType === 'comment' && !comment) return null;
  const issueId = comment ? comment.issueId : event.entityType === 'issue' ? event.entityId : null;
  if (!issueId) return null;
  const [issue] = await db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      description: issues.description,
      status: issues.status,
      projectId: issues.projectId,
      projectKey: projects.key,
      projectName: projects.name,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, feed.workspaceId)));
  // Gone, or since moved to another board: this feed no longer speaks for it.
  if (!issue || issue.projectId !== feed.projectId) return null;
  const [actor] = event.actorId
    ? await db.select({ name: users.name }).from(users).where(eq(users.id, event.actorId))
    : [];
  const payload = payloadOf(event.payload);
  return {
    kind,
    key: `${issue.projectKey}-${issue.number}`,
    title: issue.title,
    url: `${webOrigin}/workspaces/${feed.workspaceId}/issues/${issue.id}`,
    board: issue.projectName,
    actor: actor?.name ?? null,
    status: statusLabel(payload.to ?? issue.status, payload.state),
    excerpt:
      kind === 'comment'
        ? // As it reads, without the `**` of its formatting.
          plainWords(comment?.body ?? '')
        : kind === 'issue_created'
          ? issue.description
          : null,
    at: event.createdAt,
  };
}

/** Slack or Discord was down or busy: worth another try later. */
const passing = (status: number) => status === 429 || status >= 500;

export function chatPostHandler(options: Options): JobHandler {
  const refuse = options.refuse ?? refusalFor;
  const fetcher = options.fetcher ?? fetch;
  return async (payload, { db }) => {
    const job = payload as Partial<ChatPostJob>;
    if (
      typeof job.feedId !== 'string' ||
      typeof job.eventId !== 'string' ||
      !isChatEvent(job.kind)
    ) {
      throw new Error('chat.post: feedId, eventId and kind are required');
    }
    const [feed] = await db.select().from(chatFeeds).where(eq(chatFeeds.id, job.feedId));
    if (!feed?.enabled) return;
    const provider = feed.provider as ChatProvider;
    if (!isChatWebhookUrl(provider, feed.url)) {
      await note(db, feed.id, { lastError: 'Not a Slack or Discord webhook address' });
      return;
    }
    if (!(await makerMayRead(db, feed, job.kind))) {
      await note(db, feed.id, {
        lastError: 'Whoever added this feed can no longer read the board',
      });
      return;
    }
    const [event] = await db
      .select({
        id: auditEvents.id,
        workspaceId: auditEvents.workspaceId,
        entityType: auditEvents.entityType,
        entityId: auditEvents.entityId,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
        createdAt: auditEvents.createdAt,
      })
      .from(auditEvents)
      .where(and(eq(auditEvents.id, job.eventId), eq(auditEvents.workspaceId, feed.workspaceId)));
    if (!event) return;
    const facts = await factsOf(db, options.webOrigin, feed, event, job.kind);
    if (!facts) return;

    const refused = await refuse(feed.url);
    if (refused) {
      await note(db, feed.id, { lastError: `Not sent: ${refused}` });
      return;
    }
    let response: Response;
    try {
      response = await fetcher(feed.url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'content-type': 'application/json', 'user-agent': 'Robis-Chat/1' },
        body: JSON.stringify(chatMessage(provider, facts)),
      });
    } catch {
      await note(db, feed.id, {
        lastError: `Could not reach ${provider === 'slack' ? 'Slack' : 'Discord'}`,
      });
      throw new Error('chat.post: could not connect');
    }
    await response.body?.cancel();
    if (response.ok) {
      await note(db, feed.id, { lastSentAt: new Date(), lastError: null });
      return;
    }
    await note(db, feed.id, { lastError: `Answered ${response.status}` });
    if (passing(response.status)) throw new Error(`chat.post: answered ${response.status}`);
  };
}

export const chatPostHandlers = (options: Options): Handlers => ({
  [CHAT_POST_JOB]: chatPostHandler(options),
});
