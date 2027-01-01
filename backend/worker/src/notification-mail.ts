import {
  channelsFor,
  claimDigest,
  type DigestMailPayload,
  type Executor,
  heldByTwoFactor,
  issueUnsubscribeToken,
  MAIL_DIGEST_JOB,
  MAIL_NOTIFICATION_JOB,
  markDigestSent,
  markEmailed,
  type NotificationMailPayload,
  noticeVisibleTo,
  notifications,
  users,
} from '@robis/database';
import {
  digestMail,
  linkFor,
  type Mailer,
  type MailLocale,
  mailLocaleOf,
  mentionMail,
  type NotificationLine,
} from '@robis/mailer';
import type { NotificationKind } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Handlers } from './runner.ts';

/**
 * Notifications by email (C3). Both jobs read the person's settings again
 * when they send, so email turned off after a notification was made stops
 * it too, and they mail only an address the person confirmed.
 *
 * Mark after send, as account mail does: if the server takes a message and
 * the reply is lost, the retry sends it again. Marking first would lose the
 * email instead, which is the worse failure for something asked for.
 */

const actors = alias(users, 'actors');

type Row = {
  id: string;
  userId: string;
  kind: string;
  workspaceId: string | null;
  payload: string;
  actor: string | null;
};

async function rowsOf(db: Executor, ids: readonly string[]): Promise<Row[]> {
  if (ids.length === 0) return [];
  return (
    db
      .select({
        id: notifications.id,
        userId: notifications.userId,
        kind: notifications.kind,
        workspaceId: notifications.workspaceId,
        payload: notifications.payload,
        actor: actors.name,
      })
      .from(notifications)
      .leftJoin(actors, eq(actors.id, notifications.actorId))
      // Not about a private board its person has since come off (board-access.ts).
      .where(and(inArray(notifications.id, [...ids]), noticeVisibleTo()))
  );
}

/** A post, a comment on one, or a reply to a story: all on the feed, a post by its anchor. */
function feedLinkOf(
  webOrigin: string,
  workspaceId: string,
  payload: Record<string, unknown>,
): string | null {
  if (typeof payload.postId === 'string') {
    return `${webOrigin}/workspaces/${workspaceId}/feed#post-${payload.postId}`;
  }
  if (typeof payload.storyId === 'string') return `${webOrigin}/workspaces/${workspaceId}/feed`;
  return null;
}

/** An issue or a document, at the comment on it the notice is about when there is one. */
function commentedLinkOf(base: string, id: (key: string) => string | null): string | null {
  const commentId = id('commentId');
  const issueId = id('issueId');
  if (issueId) return `${base}/issues/${issueId}${commentId ? `#comment-${commentId}` : ''}`;
  const documentId = id('documentId');
  if (documentId) {
    return `${base}/documents/${documentId}${commentId ? `#doc-comment-${commentId}` : ''}`;
  }
  return null;
}

/** A page of its own a notice names: a decision, a risk, a survey, a delegation, a reimbursement request, a sign-up sheet, a poll. */
function pageLinkOf(base: string, id: (key: string) => string | null): string | null {
  const decisionId = id('decisionId');
  if (decisionId) return `${base}/decisions/${decisionId}`;
  // A risk in the register: its page.
  const riskId = id('riskId');
  if (riskId) return `${base}/risks/${riskId}`;
  // A survey: its page, where the person asked answers it.
  const surveyId = id('surveyId');
  if (surveyId) return `${base}/surveys/${surveyId}`;
  // A delegation of authority: the Delegations tab, at that delegation.
  const delegationId = id('delegationId');
  if (delegationId) return `${base}/seats/delegations#delegation-${delegationId}`;
  // A reimbursement request: its page, which shows it to whoever may read it.
  const reimbursementId = id('reimbursementId');
  if (reimbursementId) return `${base}/seats/reimbursements/${reimbursementId}`;
  // A sign-up sheet: the Sign-ups tab, at that sheet.
  const sheetId = id('sheetId');
  if (sheetId) return `${base}/seats/signups#sheet-${sheetId}`;
  // A poll asking when they are free: the meetings page, at that poll.
  const pollId = id('pollId');
  if (pollId) return `${base}/meetings#time-poll-${encodeURIComponent(pollId)}`;
  // A written resolution: the Resolutions tab, at that resolution.
  const resolutionId = id('resolutionId');
  if (resolutionId) return `${base}/seats/resolutions#resolution-${resolutionId}`;
  return null;
}

/** A place in a workspace a notification names by id: an issue, a message, a thread, a cycle, a release. */
function placeLinkOf(base: string, payload: Record<string, unknown>): string | null {
  const id = (key: string) => (typeof payload[key] === 'string' ? (payload[key] as string) : null);
  // A direct conversation: its page, which shows it to its participants only.
  const conversationId = id('conversationId');
  if (conversationId) {
    // At one of its messages when the notice is about one, as the app's own link.
    const at = id('messageId');
    return `${base}/direct?c=${encodeURIComponent(conversationId)}${at ? `#message-${at}` : ''}`;
  }
  const commented = commentedLinkOf(base, id);
  if (commented) return commented;
  const channelId = id('channelId');
  const messageId = id('messageId');
  // As the app's own link to a message (lib/links.ts): its room, scrolled to it.
  if (channelId && messageId) {
    return `${base}?channel=${encodeURIComponent(channelId)}#message-${messageId}`;
  }
  const page = pageLinkOf(base, id);
  if (page) return page;
  const threadId = id('threadId');
  if (threadId) {
    const reply = id('replyId');
    return `${base}/spaces/threads/${threadId}${reply ? `#reply-${reply}` : ''}`;
  }
  const cycleId = id('cycleId');
  const projectId = id('projectId');
  if (cycleId && projectId) return `${base}/projects/${projectId}?cycle=${cycleId}`;
  if (id('releaseId')) return `${base}/releases`;
  return null;
}

/** Where a notification leads, from the web origin and its own ids. */
export function linkOf(
  webOrigin: string,
  row: Pick<Row, 'workspaceId' | 'kind'>,
  payload: Record<string, unknown>,
): string {
  // A check in round, open now: the page where it is answered.
  if (row.kind === 'checkin_open' && row.workspaceId) {
    return `${webOrigin}/workspaces/${row.workspaceId}/checkins`;
  }
  if (row.workspaceId) {
    const place =
      placeLinkOf(`${webOrigin}/workspaces/${row.workspaceId}`, payload) ??
      feedLinkOf(webOrigin, row.workspaceId, payload);
    if (place) return place;
  }
  if (row.kind === 'nudge' && typeof payload.nudge === 'string') {
    return `${webOrigin}/guide/${payload.nudge}`;
  }
  return row.workspaceId ? `${webOrigin}/workspaces/${row.workspaceId}` : `${webOrigin}/workspaces`;
}

/**
 * What a mailed line may call the place it is about: never who is in a
 * direct conversation, which a mailbox (or whoever reads it) has no need
 * of. The inbox in the app, behind the conversation's own checks, may.
 */
function mailedTitle(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.conversationId === 'string') return undefined;
  return typeof payload.title === 'string' ? payload.title : undefined;
}

export function lineOf(webOrigin: string, row: Row): NotificationLine {
  const payload = JSON.parse(row.payload) as Record<string, unknown>;
  const text = (key: string) =>
    typeof payload[key] === 'string' ? (payload[key] as string) : undefined;
  return {
    kind: row.kind,
    actor: row.actor,
    issueKey: text('issueKey') ?? null,
    issueTitle: text('issueTitle') ?? null,
    excerpt: text('excerpt'),
    title: mailedTitle(payload),
    body: text('body'),
    change: text('change'),
    shiftFrom: text('shiftFrom'),
    shiftTo: text('shiftTo'),
    place: text('place'),
    // How many of a meeting's papers, just sent, the reader may open.
    papers: typeof payload.papers === 'number' ? String(payload.papers) : undefined,
    link: linkOf(webOrigin, row, payload),
  };
}

/**
 * The address to mail, if the person confirmed it, and the language they
 * keep. Mail for an address not confirmed is passed over, not kept for
 * later: by the time it is, the news is in the app, and a pile of old mail
 * arriving at once helps nobody.
 */
async function confirmedAddress(
  db: Executor,
  userId: string,
): Promise<{ email: string; locale: MailLocale } | null> {
  const [user] = await db
    .select({ email: users.email, verifiedAt: users.emailVerifiedAt, locale: users.locale })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user?.verifiedAt ? { email: user.email, locale: mailLocaleOf(user.locale) } : null;
}

/** Of these rows, those whose kind is still on by email for their person: one lookup a kind. */
async function stillWanted(db: Executor, userId: string, rows: readonly Row[]): Promise<Row[]> {
  const on = new Map<string, boolean>();
  for (const kind of new Set(rows.map((r) => r.kind))) {
    const channels = await channelsFor(db, [userId], kind as NotificationKind);
    on.set(kind, channels.get(userId)?.email ?? false);
  }
  const wanted = rows.filter((row) => on.get(row.kind));
  // None from a workspace that requires two-factor while they have none (C4).
  const held = new Map<string, boolean>();
  for (const id of new Set(wanted.flatMap((row) => (row.workspaceId ? [row.workspaceId] : [])))) {
    held.set(id, await heldByTwoFactor(db, userId, id));
  }
  return wanted.filter((row) => !(row.workspaceId && held.get(row.workspaceId)));
}

export function notificationMailHandlers(deps: { mailer: Mailer; webOrigin: string }): Handlers {
  const { mailer, webOrigin } = deps;
  const settings = `${webOrigin}/account`;

  return {
    [MAIL_NOTIFICATION_JOB]: async (payload, { db }) => {
      const { notificationId } = payload as NotificationMailPayload;
      const [row] = await rowsOf(db, [notificationId]);
      // Dismissed, or its person gone: nothing to send, now or on a retry.
      if (!row) return;
      const [done] = await db
        .select({ at: notifications.emailedAt })
        .from(notifications)
        .where(eq(notifications.id, row.id));
      if (done?.at) return;

      const to = await confirmedAddress(db, row.userId);
      const [wanted] = to ? await stillWanted(db, row.userId, [row]) : [];
      if (!to || !wanted) return markEmailed(db, [row.id]);

      const token = await issueUnsubscribeToken(db, row.userId, [row.kind as NotificationKind]);
      const { kind: _kind, ...line } = lineOf(webOrigin, row);
      await mailer.send(
        mentionMail(
          to.email,
          line,
          { unsubscribe: linkFor(webOrigin, '/unsubscribe', token), settings },
          to.locale,
        ),
      );
      await markEmailed(db, [row.id]);
    },

    [MAIL_DIGEST_JOB]: async (payload, { db }) => {
      const { userId, day } = payload as DigestMailPayload;
      const digest = await claimDigest(db, userId, day);
      // Sent already: a retry after the send, or a second job for the day.
      if (!digest) return;

      const to = await confirmedAddress(db, userId);
      const rows = to
        ? await stillWanted(db, userId, await rowsOf(db, digest.notificationIds))
        : [];
      if (!to || rows.length === 0) return markDigestSent(db, userId, day, digest.notificationIds);

      const kinds = [...new Set(rows.map((r) => r.kind as NotificationKind))];
      const token = await issueUnsubscribeToken(db, userId, kinds);
      await mailer.send(
        digestMail(
          to.email,
          rows.map((row) => lineOf(webOrigin, row)),
          { unsubscribe: linkFor(webOrigin, '/unsubscribe', token), settings },
          to.locale,
        ),
      );
      await markDigestSent(db, userId, day, digest.notificationIds);
    },
  };
}
