'use client';

import { ArrowBendUpLeftIcon, CheckIcon, ClockIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, type RefObject, useCallback, useId, useRef, useState } from 'react';
import { StopWatchingFromInbox } from '../features/board/stop-watching-from-inbox.tsx';
import { ProposalAnswer } from '../features/workflows/proposal-answer.tsx';
import { call, type NotificationItem } from '../lib/api.ts';
import { localToday } from '../lib/due-date.ts';
import { exportWords } from '../lib/export-words.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { Locale } from '../lib/i18n/locales.ts';
import { translate } from '../lib/i18n/translate.ts';
import type { ReplyTarget } from '../lib/inbox-reply.ts';
import { isWaiting } from '../lib/inbox-tabs.ts';
import { channelHref } from '../lib/links.ts';
import {
  describeNotification,
  noAnswerSentence,
  notificationHref,
  relativeDay,
  subjectFace,
} from '../lib/notification-text.ts';
import type { PriorityWhy } from '../lib/priority-inbox.ts';
import { settingsSectionHref } from '../lib/settings-pages.ts';
import { InboxReplyBox, ReplySent } from './inbox-reply.tsx';
import { PriorityReasonIcon } from './priority-reason.tsx';
import { formatWhen, SnoozeChoices } from './snooze-choices.tsx';

/**
 * Where a notification takes you.
 *
 * A nudge about creating your first workspace has no workspace to link to, so
 * it falls back to the index -- which is exactly where the action is.
 */
export function hrefFor(item: NotificationItem): string {
  // A nudge opens its guide rather than dumping the reader somewhere and
  // leaving them to work out what was being suggested.
  if (item.kind === 'nudge' && item.payload.nudge) {
    const workspace = item.workspaceId ? `?w=${item.workspaceId}` : '';
    return `/guide/${item.payload.nudge}${workspace}`;
  }

  // A story reply opens the feed, where the story and its replies are.
  if (item.kind === 'story_reply' && item.workspaceId) {
    return `/workspaces/${item.workspaceId}/feed`;
  }

  // Not a member yet: the answer is on the workspaces page.
  if (item.kind === 'invitation') return '/workspaces';

  // A workspace export is ready (C6): downloaded from the People page.
  if (item.kind === 'export' && item.workspaceId) {
    return settingsSectionHref(item.workspaceId, 'exports');
  }

  return notificationHref(item);
}

/** A cycle's ending and a release's day, worded as the note is read. */
const CYCLE_SAYS = {
  later: 'entry.cycle.later',
  tomorrow: 'entry.cycle.tomorrow',
  today: 'entry.cycle.today',
  past: 'entry.cycle.past',
} as const;
const RELEASE_SAYS = {
  later: 'entry.release.later',
  tomorrow: 'entry.release.tomorrow',
  today: 'entry.release.today',
  past: 'entry.release.past',
} as const;

/** Kinds whose own words say when; in Priority the reason above says it, so they name only what. */
const SAYS_WHEN: ReadonlySet<string> = new Set(['issue_due', 'cycle_ending', 'release_due']);

/** What an entry is about, its reason above saying when ("Due today"): the issue, cycle or release. */
function subjectOnly(item: NotificationItem, locale: Locale) {
  if (item.kind !== 'issue_due') {
    const fallback = translate(
      locale,
      item.kind === 'release_due' ? 'entry.aRelease' : 'entry.aCycle',
    );
    return <span className="font-medium">{item.payload.title ?? fallback}</span>;
  }
  return (
    <>
      <span className="font-medium">
        {item.payload.issueTitle ?? translate(locale, 'entry.anIssue')}
      </span>
      {item.payload.issueKey ? (
        <span className="ml-1 font-mono text-xs text-faint">{item.payload.issueKey}</span>
      ) : null}
    </>
  );
}

/**
 * Kinds whose headline is one plain line: a suggestion's title, and "No one
 * has answered your message in #design yet", a reminder you asked for.
 */
function plainHeadline(item: NotificationItem, locale: Locale): string | null {
  if (item.kind === 'nudge') return item.payload.title ?? translate(locale, 'entry.suggestion');
  return item.kind === 'no_answer' ? noAnswerSentence(item, locale) : null;
}

/** A chat room an entry names, linked apart from the entry in the inbox. */
type NamedRoom = { name: string; channelId: string };

/**
 * What an entry says first: who did what, and to what. The catch-up deck's
 * cards say it too. A room it names comes last, in the body face.
 */
export function headlineFor(item: NotificationItem, reasoned: boolean, locale: Locale = 'en') {
  const { lead, room } = headlineParts(item, reasoned, locale);
  if (!room) return lead;
  return (
    <>
      {lead}
      <span className="ml-1 font-medium">{room.name}</span>
    </>
  );
}

/**
 * An entry's headline in two parts: the words (`lead`), and the room it
 * names when it names one, so the inbox can link the room on its own
 * beside the entry's link rather than inside it.
 */
function headlineParts(
  item: NotificationItem,
  reasoned: boolean,
  locale: Locale,
): { lead: ReactNode; room: NamedRoom | null } {
  const lead = headlineLead(item, reasoned, locale);
  if (lead !== null) return { lead, room: null };
  // A mention, a comment on your issue, an assignment, a meeting change or
  // news from a space (C3). An issue is named by its key, set as code; a
  // room or a place in the body face.
  const { actor, did, subject } = describeNotification(item, undefined, undefined, locale);
  const face = subjectFace(item, subject);
  const who = (
    <>
      <span className="font-medium">{actor}</span> {did}
    </>
  );
  if (face === 'room' && subject && item.payload.channelId) {
    return { lead: who, room: { name: subject, channelId: String(item.payload.channelId) } };
  }
  return {
    lead: (
      <>
        {who}
        {subject && (
          <span
            className={face === 'issue' ? 'ml-1 font-mono text-xs text-faint' : 'ml-1 font-medium'}
          >
            {subject}
          </span>
        )}
      </>
    ),
    room: null,
  };
}

/** The headline of the kinds worded their own way; null for those said as who did what to what. */
function headlineLead(item: NotificationItem, reasoned: boolean, locale: Locale): ReactNode {
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const plain = plainHeadline(item, locale);
  if (plain) return plain;
  if (reasoned && SAYS_WHEN.has(item.kind)) return subjectOnly(item, locale);

  if (item.kind === 'cycle_ending') {
    return (
      <>
        <span className="font-medium">{item.payload.title ?? say('entry.aCycle')}</span>{' '}
        {say(CYCLE_SAYS[relativeDay(item.payload.endsOn, localToday())])}
      </>
    );
  }

  if (item.kind === 'release_due') {
    return (
      <>
        <span className="font-medium">{item.payload.title ?? say('entry.aRelease')}</span>{' '}
        {say(RELEASE_SAYS[relativeDay(item.payload.dueOn, localToday())])}
      </>
    );
  }

  if (item.kind === 'export') {
    const words = exportWords(item.payload);
    return (
      <>
        {say(words.of)}{' '}
        <span className="font-medium">{item.payload.workspaceName ?? say('entry.aWorkspace')}</span>{' '}
        {say(words.ready)}
      </>
    );
  }

  if (item.kind === 'invitation') {
    return (
      <>
        <span className="font-medium">{item.actorName ?? say('note.someone')}</span>{' '}
        {say('entry.invitedTo')}{' '}
        <span className="font-medium">{item.payload.workspaceName ?? say('entry.aWorkspace')}</span>
      </>
    );
  }

  return null;
}

/** The words under an entry's headline: a comment's or message's own, or what it is about. */
export function bodyFor(
  item: NotificationItem,
  reasoned: boolean,
  locale: Locale = 'en',
): string | undefined {
  // Its title is the headline already.
  if (reasoned && item.kind === 'issue_due') return undefined;
  if (item.kind === 'invitation') return translate(locale, 'entry.invitationBody');
  if (item.kind === 'export') return translate(locale, exportWords(item.payload).body);
  return item.kind === 'nudge' || item.kind === 'cycle_ending' || item.kind === 'release_due'
    ? item.payload.body
    : describeNotification(item, undefined, undefined, locale).body;
}

/** Under an entry's words: how many comments fold under it, and when one snoozed is back. */
function EntryNotes({ more, backAt }: { more: number; backAt: string | null }) {
  const { t, plural } = useT();
  return (
    <>
      {more > 0 ? (
        <p className="mt-1 text-[0.6875rem] text-muted">{plural('entry.moreComments', more)}</p>
      ) : null}
      {backAt ? (
        <p className="mt-1 text-[0.6875rem] text-accent-soft">
          {t('entry.back', { when: formatWhen(backAt) })}
        </p>
      ) : null}
    </>
  );
}

/** Under an entry, shown as a finger moves it: what letting go there does. */
function SwipeUnderlay({ snoozeWord }: { snoozeWord: string }) {
  const { t } = useT();
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-between bg-surface px-5 text-xs font-medium text-faint opacity-0 group-data-[swiping]/row:opacity-100"
    >
      <span className="flex items-center gap-1.5 transition-colors group-data-[swipe=done]/row:text-accent-soft">
        <CheckIcon className="h-4 w-4" weight="bold" />
        {t('entry.done')}
      </span>
      <span className="flex items-center gap-1.5 transition-colors group-data-[swipe=snooze]/row:text-accent-soft">
        {snoozeWord}
        <ClockIcon className="h-4 w-4" weight="bold" />
      </span>
    </div>
  );
}

/** A link to join a call, only ever https (as joinUrlSchema keeps it); anything else is no link. */
function joinLinkOf(payload: NotificationItem['payload']): string | null {
  const link = payload.joinUrl;
  return typeof link === 'string' && /^https:\/\/\S+$/i.test(link) ? link : null;
}

/**
 * Under a meeting heads-up with a link: Join, in a new tab. `noopener`
 * keeps the call's page from reaching back into this one, and
 * `noreferrer` keeps the workspace's address out of its logs.
 */
function JoinMeeting({ link, title }: { link: string; title: string | undefined }) {
  const { t } = useT();
  return (
    <div className="px-4 pb-2">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center rounded-md bg-accent px-3 text-xs font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:min-h-0 md:py-1"
      >
        {t('entry.join')}
        <span className="sr-only">
          {' '}
          {t('entry.joinWhere', { title: title ?? t('entry.theMeeting') })}
        </span>
      </a>
    </div>
  );
}

/**
 * What a kind of entry lets you do in place: answer a proposal, stop
 * watching the board a new issue arrived on, or join a meeting about to
 * start.
 */
function EntryAction({ item, onDone }: { item: NotificationItem; onDone: () => void }) {
  const { workspaceId, payload } = item;
  if (!workspaceId) return null;
  // No way in to a meeting called off or moved since the heads-up.
  const joinLink = item.kind === 'meeting_soon' && !payload.overtaken ? joinLinkOf(payload) : null;
  if (joinLink) {
    return <JoinMeeting link={joinLink} title={payload.title ?? undefined} />;
  }
  if (item.kind === 'proposal' && payload.proposalId) {
    return (
      <ProposalAnswer
        workspaceId={workspaceId}
        proposalId={String(payload.proposalId)}
        onAnswered={onDone}
      />
    );
  }
  if (item.kind === 'board_issue' && payload.projectId) {
    return (
      <StopWatchingFromInbox
        workspaceId={workspaceId}
        projectId={String(payload.projectId)}
        boardName={payload.title ? String(payload.title) : undefined}
      />
    );
  }
  return null;
}

/**
 * The reply box's state for one entry: open or not, and where the last
 * answer went. Closing it, or sending, gives focus back to the entry, so
 * the keys go on from where they were.
 */
function useEntryReply(target: ReplyTarget | null, onReplied: (() => void) | undefined) {
  const [open, setOpen] = useState(false);
  const [sentHref, setSentHref] = useState<string | null>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const backToEntry = useCallback(() => {
    requestAnimationFrame(() => linkRef.current?.focus());
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    backToEntry();
  }, [backToEntry]);
  const sent = useCallback(
    (href: string) => {
      setOpen(false);
      setSentHref(href);
      onReplied?.();
      backToEntry();
    },
    [onReplied, backToEntry],
  );
  const toggle = useCallback(() => {
    if (!target) return;
    setSentHref(null);
    setOpen((was) => !was);
  }, [target]);
  return { open, sentHref, linkRef, close, sent, toggle };
}

/** Beside Snooze on an entry that can be answered: opens the box under it, as R does. */
function ReplyButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      data-reply
      onClick={onToggle}
      aria-expanded={open}
      title={t('inboxReply.replyKey')}
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-[0.6875rem] text-faint transition-colors hover:bg-surface hover:text-content md:h-7 md:min-w-0 md:px-1.5"
    >
      <ArrowBendUpLeftIcon aria-hidden="true" className="h-3.5 w-3.5" />
      <span className="sr-only md:not-sr-only">{t('inboxReply.reply')}</span>
    </button>
  );
}

/** Under an entry that can be answered: the box while it is open, and "Sent" once it went. */
function ReplyUnder({
  entryId,
  target,
  reply,
  onFollow,
}: {
  entryId: string;
  target: ReplyTarget;
  reply: ReturnType<typeof useEntryReply>;
  /** Following "See it there": the entry is opened, as its own link does. */
  onFollow: () => void;
}) {
  return (
    <>
      {reply.open ? (
        <InboxReplyBox
          entryId={entryId}
          target={target}
          onSent={reply.sent}
          onClose={reply.close}
        />
      ) : null}
      <ReplySent href={reply.sentHref} onFollow={onFollow} />
    </>
  );
}

/**
 * What an entry says, and its link: why it is in Priority as an icon, who
 * did what, a room it names linked on its own, and the words under it. The
 * entry's link reaches over the whole box (its ::after), so the room's link
 * sits beside it, never inside it.
 */
function EntryFace({
  item,
  why,
  more,
  backAt,
  dim,
  linkRef,
  onOpen,
}: {
  item: NotificationItem;
  why: PriorityWhy | null;
  more: number;
  backAt: string | null;
  dim: boolean;
  linkRef: RefObject<HTMLAnchorElement | null>;
  onOpen: () => void;
}) {
  const { locale } = useT();
  // The reason is said by its icon, not a line of words, so the headline and
  // the words under it say the whole of it ("Due today REL-3").
  const body = bodyFor(item, false, locale);
  const headline = headlineParts(item, false, locale);
  const reasonId = useId();
  const bodyId = useId();
  // The link names who did what; its reason and words follow, read as its description.
  const describedBy = [why ? reasonId : null, body ? bodyId : null].filter(Boolean).join(' ');
  return (
    <div className={`relative flex min-w-0 flex-1 gap-2.5 px-4 py-3 ${dim ? 'opacity-60' : ''}`}>
      {why ? <PriorityReasonIcon why={why} id={reasonId} /> : null}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-content">
          <Link
            ref={linkRef}
            href={hrefFor(item)}
            onClick={onOpen}
            data-entry-link
            aria-describedby={describedBy || undefined}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent-soft"
          >
            {headline.lead}
          </Link>
          {headline.room && item.workspaceId ? (
            <>
              {' '}
              <Link
                href={channelHref(item.workspaceId, headline.room.channelId)}
                onClick={onOpen}
                className="relative rounded-sm font-medium text-content underline decoration-line underline-offset-2 transition-colors hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {headline.room.name}
              </Link>
            </>
          ) : null}
        </p>
        {body && (
          <p id={bodyId} className="mt-1 line-clamp-2 text-xs text-faint">
            {body}
          </p>
        )}
        <EntryNotes more={more} backAt={backAt} />
      </div>
    </div>
  );
}

/**
 * One inbox entry: where it leads, put off for later, or done. In Priority
 * it says first why it is there (`why`). One waiting under Later says when
 * it is back, and can be brought back now. One where someone said something
 * to the reader can be answered in place (`replyTarget`), where it was said.
 * On a phone it swipes: right for done, left to snooze (use-swipe-triage.ts
 * reads the data marks here).
 */
export function InboxEntry({
  item,
  more = 0,
  why = null,
  replyTarget = null,
  onOpen,
  onDone,
  onReplied,
}: {
  item: NotificationItem;
  /** Older comments on the same issue folded under this one. */
  more?: number;
  /** Why it is in Priority; null elsewhere. */
  why?: PriorityWhy | null;
  /** Where an answer goes, when it can be answered here and the reader may; null otherwise. */
  replyTarget?: ReplyTarget | null;
  onOpen: () => void;
  onDone: () => void;
  /** An answer was sent: the entry is read. */
  onReplied?: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [choosing, setChoosing] = useState(false);
  const reply = useEntryReply(replyTarget, onReplied);
  const waiting = isWaiting(item.snoozedUntil, Date.now());
  const snooze = useMutation({
    mutationFn: (until: Date | null) =>
      call(contracts['notifications.snooze'], {
        params: { notificationId: item.id },
        body: { until },
      }),
    onSuccess: () => {
      setChoosing(false);
      return queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
  const unread = !item.readAt && !waiting;
  // Read, it steps back; one waiting under Later is not read yet.
  const dim = Boolean(item.readAt) && !waiting;

  return (
    <li data-inbox-row data-entry-id={item.id} className="group/row relative overflow-hidden">
      <SwipeUnderlay snoozeWord={t(waiting ? 'entry.bringBack' : 'entry.snooze')} />
      <div
        data-swipe-face
        className="relative flex items-start bg-raised transition-colors hover:bg-surface touch-pan-y"
      >
        {/* At the row's left edge, level with the first line, where the eye starts. */}
        {unread ? (
          <span
            aria-hidden="true"
            data-unread-dot
            className="pointer-events-none absolute left-1.5 top-[19px] h-1.5 w-1.5 rounded-full bg-accent-soft"
          />
        ) : null}
        <EntryFace
          item={item}
          why={why}
          more={more}
          backAt={waiting ? item.snoozedUntil : null}
          dim={dim}
          linkRef={reply.linkRef}
          onOpen={onOpen}
        />
        <div className="mr-1.5 mt-1.5 flex shrink-0 items-center gap-0.5 md:mr-2 md:mt-2">
          <button
            type="button"
            data-snooze
            onClick={() => (waiting ? snooze.mutate(null) : setChoosing((open) => !open))}
            aria-expanded={waiting ? undefined : choosing}
            disabled={snooze.isPending}
            title={waiting ? undefined : t('entry.snoozeKey')}
            className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-[0.6875rem] text-faint transition-colors hover:bg-surface hover:text-content disabled:opacity-50 md:h-7 md:min-w-0 md:px-1.5"
          >
            {waiting ? (
              t('entry.bringBack')
            ) : (
              <>
                <ClockIcon aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="sr-only md:not-sr-only">{t('entry.snooze')}</span>
              </>
            )}
          </button>
          {replyTarget ? <ReplyButton open={reply.open} onToggle={reply.toggle} /> : null}
          {/* No confirmation here: Undo is offered for a moment after, and
              a modal per notification would be worse than the mistake. */}
          <button
            type="button"
            onClick={onDone}
            aria-label={t('entry.markDone')}
            title={t('entry.doneKey')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md text-faint transition-colors hover:bg-accent/10 hover:text-content md:h-7 md:w-7"
          >
            <CheckIcon aria-hidden="true" className="h-4 w-4" weight="bold" />
          </button>
        </div>
      </div>
      <EntryAction item={item} onDone={onDone} />
      {replyTarget ? (
        <ReplyUnder entryId={item.id} target={replyTarget} reply={reply} onFollow={onOpen} />
      ) : null}
      {choosing && !waiting && (
        <SnoozeChoices
          pending={snooze.isPending}
          onChoose={(until) => snooze.mutate(until)}
          onCancel={() => setChoosing(false)}
        />
      )}
      {snooze.isError && (
        <p role="alert" className="px-4 pb-2 text-xs text-danger-soft">
          {(snooze.error as Error).message}
        </p>
      )}
    </li>
  );
}
