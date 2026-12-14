import { type contracts, type ResponseOf, UNREAD_SHOWN_MAX } from '@robis/shared';
import { channelHref, issueHref } from '../../lib/links.ts';
import { describeNotification, notificationHref } from '../../lib/notification-text.ts';
import { STATUS_NAMES } from '../../lib/status-names.ts';

/**
 * Catch me up (the home): what changed since you last looked, worded as
 * short lines in groups, each a link. Kept apart from the card so it can be
 * tested; the card only draws it.
 */

/** `GET /workspaces/catch-up`, as its contract describes it. */
export type CatchUp = ResponseOf<(typeof contracts)['workspaces.catchUp']>;

/** An inbox entry, as much of one as a mention line needs. */
export type CatchUpMention = Parameters<typeof describeNotification>[0] & {
  id: string;
  createdAt: string;
};

export type CatchUpLine = {
  id: string;
  /** An issue's key or a mention's place, set in a fixed width; empty when none. */
  subject: string;
  label: string;
  /** Who did what, said plainly. */
  detail: string;
  /** The workspace it happened in. */
  place: string;
  href: string;
};

export type CatchUpGroup = { id: string; title: string; lines: CatchUpLine[] };

/** How far back the first visit reaches, with nothing kept from before. */
const FIRST_LOOK_MS = 24 * 60 * 60 * 1000;

/** A moment kept in storage, or null when it is not one, or is still to come. */
function keptMoment(value: string | null, now: Date): Date | null {
  if (!value) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) || at > now ? null : at;
}

/**
 * Where this visit reads from: the window already held by this tab (so a
 * reload does not empty the card), else the last visit kept in this
 * browser, else a day back. `keep` is this visit, for the next one.
 */
export function catchUpSince({
  kept,
  held,
  now,
}: {
  /** The last visit, from local storage. */
  kept: string | null;
  /** This tab's window, from session storage. */
  held: string | null;
  now: Date;
}): { since: string; keep: string } {
  const since =
    keptMoment(held, now) ?? keptMoment(kept, now) ?? new Date(now.getTime() - FIRST_LOOK_MS);
  return { since: since.toISOString(), keep: now.toISOString() };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago the window opens, said in whole minutes, hours or days. */
export function sinceSaying(since: string, now: Date): string {
  const elapsed = Math.max(0, now.getTime() - new Date(since).getTime());
  if (elapsed < MINUTE_MS) return 'Since a moment ago';
  const [n, unit] =
    elapsed < HOUR_MS
      ? [Math.floor(elapsed / MINUTE_MS), 'minute']
      : elapsed < DAY_MS
        ? [Math.floor(elapsed / HOUR_MS), 'hour']
        : [Math.floor(elapsed / DAY_MS), 'day'];
  return `Since ${n} ${plural(n, unit, `${unit}s`)} ago`;
}

function issueDetail(issue: CatchUp['issues'][number]): string {
  const who = issue.actorName ?? 'Someone';
  if (issue.change === 'created') return `${who} filed it`;
  if (issue.change === 'moved') return `${who} moved it to ${STATUS_NAMES[issue.status]}`;
  return issue.status === 'CANCELED' ? `${who} canceled it` : `${who} finished it`;
}

function issueLines(data: CatchUp): CatchUpLine[] {
  return data.issues.map((issue) => ({
    id: `issue-${issue.id}`,
    subject: issue.key,
    label: issue.title,
    detail: issueDetail(issue),
    place: issue.workspaceName,
    href: issueHref(issue.workspaceId, issue.id),
  }));
}

function commentLines(data: CatchUp): CatchUpLine[] {
  return data.comments.map((entry) => {
    const who = entry.actorName ?? 'someone';
    return {
      id: `comments-${entry.issueId}`,
      subject: entry.key,
      label: entry.title,
      detail:
        entry.count === 1 ? `1 new, from ${who}` : `${entry.count} new, the latest from ${who}`,
      place: entry.workspaceName,
      href: `${issueHref(entry.workspaceId, entry.issueId)}#comment-${entry.commentId}`,
    };
  });
}

function mentionLines(
  mentions: readonly CatchUpMention[],
  since: string,
  workspaceNames: ReadonlyMap<string, string>,
): CatchUpLine[] {
  const from = new Date(since).getTime();
  return mentions
    .filter((item) => item.kind === 'mention' && new Date(item.createdAt).getTime() > from)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((item) => {
      const text = describeNotification(item);
      return {
        id: `mention-${item.id}`,
        subject: text.subject ?? '',
        label: text.body ?? item.payload.issueTitle ?? '',
        detail: `${text.actor} ${text.did}`,
        place: item.workspaceId ? (workspaceNames.get(item.workspaceId) ?? '') : '',
        href: notificationHref(item),
      };
    });
}

function roomLines(data: CatchUp): CatchUpLine[] {
  return data.rooms.map((room) => {
    const count = room.unread >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : String(room.unread);
    return {
      id: `room-${room.channelId}`,
      subject: '',
      label: `#${room.name}`,
      detail: `${count} ${plural(room.unread, 'message', 'messages')} waiting`,
      place: room.workspaceName,
      href: channelHref(room.workspaceId, room.channelId),
    };
  });
}

/**
 * The card's groups in a fixed order (issues, comments, mentions, chat),
 * leaving out any with nothing in it. None at all means you are up to date.
 */
export function catchUpGroups(
  data: CatchUp,
  mentions: readonly CatchUpMention[],
  workspaceNames: ReadonlyMap<string, string>,
): CatchUpGroup[] {
  const groups: CatchUpGroup[] = [
    { id: 'issues', title: 'Issues', lines: issueLines(data) },
    { id: 'comments', title: 'Comments', lines: commentLines(data) },
    {
      id: 'mentions',
      title: 'Mentions',
      lines: mentionLines(mentions, data.since, workspaceNames),
    },
    { id: 'chat', title: 'Chat', lines: roomLines(data) },
  ];
  return groups.filter((group) => group.lines.length > 0);
}
