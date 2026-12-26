import { type contracts, type ResponseOf, UNREAD_SHOWN_MAX } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { type PluralKey, translate, translatePlural } from '../../lib/i18n/translate.ts';
import { channelHref, issueHref } from '../../lib/links.ts';
import { describeNotification, notificationHref } from '../../lib/notification-text.ts';
import { statusLabel } from '../../lib/status-names.ts';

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

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago the window opens, said in whole minutes, hours or days. */
export function sinceSaying(since: string, now: Date, locale: Locale = 'en'): string {
  const elapsed = Math.max(0, now.getTime() - new Date(since).getTime());
  if (elapsed < MINUTE_MS) return translate(locale, 'catchUp.sinceMoment');
  const [n, key]: [number, PluralKey] =
    elapsed < HOUR_MS
      ? [Math.floor(elapsed / MINUTE_MS), 'catchUp.sinceMinutes']
      : elapsed < DAY_MS
        ? [Math.floor(elapsed / HOUR_MS), 'catchUp.sinceHours']
        : [Math.floor(elapsed / DAY_MS), 'catchUp.sinceDays'];
  return translatePlural(locale, key, n);
}

function issueDetail(issue: CatchUp['issues'][number], locale: Locale): string {
  const who = issue.actorName ?? translate(locale, 'catchUp.someone');
  if (issue.change === 'created') return translate(locale, 'catchUp.filed', { who });
  if (issue.change === 'moved') {
    return translate(locale, 'catchUp.moved', { who, status: statusLabel(issue.status, locale) });
  }
  return translate(locale, issue.status === 'CANCELED' ? 'catchUp.canceled' : 'catchUp.finished', {
    who,
  });
}

function issueLines(data: CatchUp, locale: Locale): CatchUpLine[] {
  return data.issues.map((issue) => ({
    id: `issue-${issue.id}`,
    subject: issue.key,
    label: issue.title,
    detail: issueDetail(issue, locale),
    place: issue.workspaceName,
    href: issueHref(issue.workspaceId, issue.id),
  }));
}

function commentLines(data: CatchUp, locale: Locale): CatchUpLine[] {
  return data.comments.map((entry) => {
    const who = entry.actorName ?? translate(locale, 'catchUp.someoneLower');
    return {
      id: `comments-${entry.issueId}`,
      subject: entry.key,
      label: entry.title,
      detail:
        entry.count === 1
          ? translate(locale, 'catchUp.commentOne', { who })
          : translate(locale, 'catchUp.commentMany', { count: entry.count, who }),
      place: entry.workspaceName,
      href: `${issueHref(entry.workspaceId, entry.issueId)}#comment-${entry.commentId}`,
    };
  });
}

function mentionLines(
  mentions: readonly CatchUpMention[],
  since: string,
  workspaceNames: ReadonlyMap<string, string>,
  locale: Locale,
): CatchUpLine[] {
  const from = new Date(since).getTime();
  return mentions
    .filter((item) => item.kind === 'mention' && new Date(item.createdAt).getTime() > from)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((item) => {
      const text = describeNotification(item, undefined, undefined, locale);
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

function roomLines(data: CatchUp, locale: Locale): CatchUpLine[] {
  return data.rooms.map((room) => {
    const count = room.unread >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : String(room.unread);
    return {
      id: `room-${room.channelId}`,
      subject: '',
      label: `#${room.name}`,
      detail: translatePlural(locale, 'catchUp.waiting', room.unread, { count }),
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
  locale: Locale = 'en',
): CatchUpGroup[] {
  const groups: CatchUpGroup[] = [
    { id: 'issues', title: translate(locale, 'catchUp.issues'), lines: issueLines(data, locale) },
    {
      id: 'comments',
      title: translate(locale, 'catchUp.comments'),
      lines: commentLines(data, locale),
    },
    {
      id: 'mentions',
      title: translate(locale, 'home.mentions'),
      lines: mentionLines(mentions, data.since, workspaceNames, locale),
    },
    { id: 'chat', title: translate(locale, 'nav.chat'), lines: roomLines(data, locale) },
  ];
  return groups.filter((group) => group.lines.length > 0);
}
