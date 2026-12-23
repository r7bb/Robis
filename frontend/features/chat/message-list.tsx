'use client';

import type { Avatar as AvatarRef, MessageReaction, UserStatus } from '@robis/shared';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { EmptyView } from '../../components/empty-view.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { BASE_URL } from '../../lib/api.ts';
import { personHref } from '../../lib/links.ts';
import { type PersonFacts, personTitle } from '../../lib/person-title.ts';
import { quotePreview } from '../../lib/quote-preview.ts';
import { formatDaySeparator, formatExact, formatTime, isSameDay } from '../../lib/time.ts';
import { useArrivals } from '../../lib/use-arrivals.ts';
import { useMemberFacts, useMemberStatuses } from '../../lib/use-member-avatars.ts';
import { usePeople } from '../../lib/use-people.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { AskFromMessage } from '../asks/ask-from-message.tsx';
import { AskMark } from '../asks/ask-mark.tsx';
import { IssueFromMessage } from '../assist/issue-from-message.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { StoryRing } from '../stories/story-ring.tsx';
import { messageWordsLook } from './big-emoji.ts';
import {
  EDIT_LAST_MESSAGE,
  firstUnread,
  JUMP_AFTER_PX,
  jumpAfter,
  lastOwnMessage,
  namesMe,
} from './chat-place.ts';
import { CopyMessageLink, CopyMessageText } from './copy-message-link.tsx';
import { MarkUnreadButton } from './mark-unread.tsx';
import { MessageBody } from './message-body.tsx';
import { EditMessage } from './message-edit.tsx';
import { MessageMenu } from './message-menu.tsx';
import { PinButton, PinnedMark } from './message-pins.tsx';
import { MessageReactions, ReactPicker, useReactTo } from './message-reactions.tsx';
import { ReplyButton, ReplyQuote, useReplyStart } from './message-reply.tsx';
import { SaveButton } from './message-save.tsx';
import type { ChatMessage } from './types.ts';
import { type OlderPage, useSeekMessage } from './use-seek-message.ts';
import { useSwipeReply } from './use-swipe-reply.ts';

/**
 * The transcript.
 *
 * Two pieces of grouping do most of the work of making a chat log readable:
 * a date separator when the day changes, and suppressing the avatar and name
 * on consecutive messages from one person. Without them every line carries
 * the same header and the eye has nothing to anchor on.
 */

/** Consecutive messages group only if they are also close in time. */
const GROUP_WINDOW_MS = 5 * 60_000;

function groupsWith(message: ChatMessage, previous: ChatMessage | undefined): boolean {
  if (!previous) return false;
  if (previous.authorId !== message.authorId) return false;
  if (!isSameDay(previous.createdAt, message.createdAt)) return false;

  const gap = new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime();
  return gap < GROUP_WINDOW_MS;
}

/** Within this of the end, the reader is reading the latest and stays with it. */
const PINNED_WITHIN_PX = 40;

export function MessageList({
  workspaceId,
  messages,
  currentUserId,
  avatars,
  canModerate,
  canReact,
  canPin = false,
  newSince,
  onDelete,
  onLoadOlder,
  hasOlder,
  loadingOlder,
  loaded = true,
}: {
  workspaceId: string;
  messages: ChatMessage[];
  currentUserId: string | null;
  avatars?: ReadonlyMap<string, AvatarRef>;
  canModerate: boolean;
  canReact: boolean;
  /** May pin and unpin messages here: members and up. */
  canPin?: boolean;
  /** How far the reader had read on opening the room; null when nothing was new. */
  newSince: string | null;
  onDelete: (messageId: string) => void;
  /** Load the next older page; settles to how it went, so a search can wait for it. */
  onLoadOlder: () => Promise<OlderPage>;
  hasOlder: boolean;
  loadingOlder: boolean;
  /** Its history has come, so what turns up from now on arrived live. */
  loaded?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  /** The column of messages, watched for growth while the reader is at the end. */
  const messagesColumn = useRef<HTMLDivElement>(null);
  const firstNewId = firstUnread(messages, newSince, currentUserId);
  // The message whose words are open to change: one at a time, opened by Edit or by Up in the empty box.
  const [editingId, setEditingId] = useState<string | null>(null);
  const statuses = useMemberStatuses();
  // The reader's own @name, so a message naming them is marked.
  const { people } = usePeople(workspaceId);
  const myHandle = (currentUserId && people.get(currentUserId)?.username) || null;
  const facts = useMemberFacts();
  const reactTo = useReactTo(workspaceId);
  const reactInMenu = (messageId: string, reaction: MessageReaction, on: boolean) => {
    const message = messages.find((m) => m.id === messageId);
    if (message) reactTo.mutate({ message, reaction, on });
  };
  const latest = useRef({ messages, currentUserId });
  latest.current = { messages, currentUserId };
  useEffect(() => {
    const editLast = () => {
      const id = lastOwnMessage(latest.current.messages, latest.current.currentUserId);
      if (id) setEditingId(id);
    };
    window.addEventListener(EDIT_LAST_MESSAGE, editLast);
    return () => window.removeEventListener(EDIT_LAST_MESSAGE, editLast);
  }, []);
  const stopEditing = useCallback(() => {
    setEditingId(null);
    // Back to the message box, ready for the next one.
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label^="Message #"]')?.focus();
  }, []);
  const bottomAnchor = useRef<HTMLDivElement>(null);
  // Messages that come in while the channel is open slide in; older ones paged in do not.
  const arrived = useArrivals(
    messages.map((message) => message.id),
    loaded,
    'last',
  );

  /*
   * Follow the conversation, but only if the reader is already at the end.
   *
   * Yanking someone back to the bottom while they are reading history is one
   * of the more irritating things a chat client can do, so the scroll is
   * conditional on them being near it already. The threshold is generous
   * enough to survive the few pixels of drift a new message introduces.
   */
  const lastId = messages.at(-1)?.id;

  // A room opens on its latest message, unless a link names one to open at.
  const landed = useRef(false);
  // Up in the history: the way back to the newest, and what came in since.
  const [jump, jumpTo] = useReducer(jumpAfter, { away: false, fresh: 0 });
  const still = useReducedMotion();

  // The id of the newest message is the whole trigger. Depending on
  // `messages` instead would re-run on every refetch that returns the same
  // conversation, scrolling the reader down while they are reading up.
  useEffect(() => {
    const element = scroller.current;
    if (!element || !lastId) return;

    if (!landed.current) {
      landed.current = true;
      if (!window.location.hash.startsWith('#message-')) {
        element.scrollTop = element.scrollHeight;
      }
      return;
    }

    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (distanceFromBottom > 160) {
      jumpTo({ type: 'arrived' });
      return;
    }

    bottomAnchor.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

  // Pinned while the reader is at the end: what loads in after a message is
  // drawn (a picture, an avatar, the unread line) grows the column, and what
  // appears under the list shortens it; either way the newest message must
  // stay in view, not slip under the composer.
  const pinned = useRef(true);
  useEffect(() => {
    const element = scroller.current;
    const column = messagesColumn.current;
    if (!element || !column) return;
    // The list's height when last measured. A scroll that arrives with a
    // different height came with a resize (something drawn under the list),
    // not from the reader, so it does not decide whether they left the end:
    // the browser hands out scroll events before resize ones in a frame, and
    // the newest message would otherwise be left below the fold.
    let measured = element.clientHeight;
    const onScroll = () => {
      if (element.clientHeight !== measured) return;
      const fromEnd = element.scrollHeight - element.scrollTop - element.clientHeight;
      pinned.current = fromEnd < PINNED_WITHIN_PX;
      jumpTo({ type: 'scrolled', away: fromEnd > JUMP_AFTER_PX });
    };
    const keep = new ResizeObserver(() => {
      measured = element.clientHeight;
      if (pinned.current && !window.location.hash.startsWith('#message-')) {
        element.scrollTop = element.scrollHeight;
      }
    });
    element.addEventListener('scroll', onScroll, { passive: true });
    keep.observe(column);
    // And the list's own height: something drawn under it after it opened
    // (a tip, the reply bar, a message waiting to send) shortens it, which
    // would leave the newest message hidden below the fold.
    keep.observe(element);
    return () => {
      element.removeEventListener('scroll', onScroll);
      keep.disconnect();
    };
  }, []);

  // A link to one message (from search) opens at it.
  useScrollToHash(messages.length > 0);
  // A message swiped left with a finger is answered, as Reply would.
  const startReply = useReplyStart();
  useSwipeReply(
    scroller,
    startReply
      ? (id) => {
          const message = latest.current.messages.find((m) => m.id === id);
          if (message) startReply(message);
        }
      : null,
  );
  // A reply's quote whose original is further back: older pages until it is found.
  const quotedMissing = useSeekMessage({
    loadOlder: onLoadOlder,
    // Not kept at the newest while the search loads pages and jumps.
    holdStill: () => {
      pinned.current = false;
    },
  });

  return (
    // `justify-end` on a `min-h-full` inner column is what anchors a short
    // conversation to the bottom, next to the composer, the way every chat
    // client does it. Without it two messages hang at the top of a tall
    // column with the composer stranded far below them.
    //
    // `shrink-0` keeps that column as tall as its messages. As a flex item it
    // would otherwise shrink to the scroller's height, and a long conversation
    // would overflow upward, past the top, where no scrolling reaches; and
    // `min-h-0` lets the scroller itself be shorter than its content.
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3">
        <div ref={messagesColumn} className="flex min-h-full shrink-0 flex-col justify-end">
          {quotedMissing ? (
            <p role="status" className="mb-3 text-center text-xs text-faint">
              That message is too far back to find here.
            </p>
          ) : null}
          {hasOlder ? (
            <div className="mb-3 text-center">
              <button
                type="button"
                onClick={() => void onLoadOlder()}
                disabled={loadingOlder}
                className="rounded-full border border-line px-3 py-1 text-xs text-muted transition-colors hover:border-accent-soft hover:text-content disabled:opacity-50"
              >
                {loadingOlder ? 'Loading…' : 'Load earlier messages'}
              </button>
            </div>
          ) : null}

          {messages.length > 0 ? null : loaded ? (
            <div className="pt-8">
              <EmptyView view="messages" />
            </div>
          ) : (
            <LoadingMessages />
          )}

          <ol className="space-y-0.5">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const grouped = groupsWith(message, previous);
              const newDay = !previous || !isSameDay(previous.createdAt, message.createdAt);

              return (
                <Fragment key={message.id}>
                  {/* Its own item, so it can hold to the top of the list while its day is read. */}
                  {newDay ? <DaySeparator at={message.createdAt} /> : null}
                  <li
                    id={`message-${message.id}`}
                    data-arrived={arrived(message.id) || undefined}
                    className="scroll-mt-16"
                  >
                    {message.id === firstNewId ? <NewSeparator /> : null}

                    <MessageRow
                      workspaceId={workspaceId}
                      message={message}
                      myId={currentUserId}
                      avatar={avatars?.get(message.authorId) ?? null}
                      status={statuses.get(message.authorId) ?? null}
                      facts={facts.get(message.authorId) ?? {}}
                      grouped={grouped}
                      deletable={canModerate || message.authorId === currentUserId}
                      editable={message.authorId === currentUserId && message.body !== ''}
                      editing={editingId === message.id}
                      onEdit={() => setEditingId(message.id)}
                      onEditDone={stopEditing}
                      canReact={canReact}
                      canPin={canPin}
                      onDelete={() => onDelete(message.id)}
                      mentionsMe={
                        message.authorId !== currentUserId && namesMe(message.body, myHandle)
                      }
                    />
                  </li>
                </Fragment>
              );
            })}
          </ol>
          <MessageMenu
            column={messagesColumn}
            messages={messages}
            onReact={canReact ? reactInMenu : undefined}
          />
          <ArrivalLog messages={messages} arrived={arrived} myId={currentUserId} />

          <div ref={bottomAnchor} />
        </div>
      </div>
      {jump.away ? (
        <JumpToLatest
          fresh={jump.fresh}
          onJump={() => {
            const element = scroller.current;
            element?.scrollTo({ top: element.scrollHeight, behavior: still ? 'auto' : 'smooth' });
            pinned.current = true;
            jumpTo({ type: 'jumped' });
          }}
        />
      ) : null}
    </div>
  );
}

/** Back to the newest message, saying how many came in while reading up. */
function JumpToLatest({ fresh, onJump }: { fresh: number; onJump: () => void }) {
  return (
    <button
      type="button"
      onClick={onJump}
      className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-raised px-3 py-1 text-xs font-medium text-content shadow-lg shadow-black/20 transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {fresh > 0
          ? `${fresh} new ${fresh === 1 ? 'message' : 'messages'} ↓`
          : 'Back to the latest ↓'}
      </span>
    </button>
  );
}

/** Where what you had not read begins. */
function NewSeparator() {
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="h-px flex-1 bg-accent/50" />
      <span className="text-xs font-medium text-accent-soft">
        New<span className="sr-only"> messages from here</span>
      </span>
      <span className="h-px flex-1 bg-accent/50" />
    </div>
  );
}

/** While the history is on its way: a few quiet rows, not "No messages yet". */
function LoadingMessages() {
  return (
    <div className="space-y-3 pt-8">
      <p className="sr-only" role="status">
        Loading messages…
      </p>
      {[0.6, 0.4, 0.75].map((width) => (
        <div key={width} aria-hidden="true" className="flex items-start gap-3 px-2">
          <span className="size-8 shrink-0 rounded-full bg-content/5 motion-safe:animate-pulse" />
          <span
            className="mt-1 h-3 rounded bg-content/5 motion-safe:animate-pulse"
            style={{ width: `${width * 100}%` }}
          />
        </div>
      ))}
    </div>
  );
}

/** How many of the newest live arrivals the hidden log keeps. */
const SPOKEN_ARRIVALS = 5;

/**
 * What a screen reader hears as a conversation goes on: each message that
 * comes in from someone else, once. The list itself is not the live region:
 * the history loading, earlier pages coming in and reactions landing would
 * all count as additions there and be read out.
 */
function ArrivalLog({
  messages,
  arrived,
  myId,
}: {
  messages: readonly ChatMessage[];
  arrived: (id: string) => boolean;
  myId: string | null;
}) {
  const fresh = messages
    .filter(
      (message) =>
        arrived(message.id) &&
        message.authorId !== myId &&
        (message.body !== '' || Boolean(message.image)),
    )
    .slice(-SPOKEN_ARRIVALS);
  return (
    <div role="log" aria-live="polite" aria-relevant="additions" className="sr-only">
      {fresh.map((message) => (
        <p key={message.id}>
          {message.body
            ? `${message.authorName}: ${message.body}`
            : `${message.authorName} sent a picture`}
        </p>
      ))}
    </div>
  );
}

/**
 * The day the messages under it were sent. It holds to the top of the list
 * while that day is read, on the list's own colour, so it is never cut in
 * half by whatever sits above the list; the next day's slides over it.
 */
function DaySeparator({ at }: { at: string }) {
  return (
    <li
      data-day-separator
      // `-top-3`: browsers hold a sticky box inside the list's own padding
      // (py-3), which would leave a strip for messages to show through above it.
      className="sticky -top-3 z-10 -mx-4 flex items-center gap-3 bg-surface px-4 py-2"
    >
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      <span className="text-xs font-medium text-muted">{formatDaySeparator(at)}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </li>
  );
}

function MessageRow({
  workspaceId,
  message,
  myId,
  avatar,
  grouped,
  deletable,
  editable,
  editing,
  onEdit,
  onEditDone,
  canReact,
  canPin,
  onDelete,
  status,
  facts,
  mentionsMe = false,
}: {
  workspaceId: string;
  message: ChatMessage;
  /** The reader, so an ask of them reads "Asked of you" and offers Mark answered. */
  myId: string | null;
  /** It @names the reader: the row is marked, as Slack has it. */
  mentionsMe?: boolean;
  avatar: AvatarRef;
  grouped: boolean;
  deletable: boolean;
  /** Your own words: only their author may change them. */
  editable: boolean;
  /** Its words open to change now. */
  editing: boolean;
  onEdit: () => void;
  onEditDone: () => void;
  canReact: boolean;
  canPin: boolean;
  onDelete: () => void;
  /** The author's status, beside their name. */
  status: UserStatus | null;
  /** What the author's name says when pointed at: what they do, their bio, their local time. */
  facts: PersonFacts;
}) {
  return (
    <div
      data-message-row
      data-message-id={message.id}
      data-mentions-me={mentionsMe || undefined}
      className={`group relative flex flex-wrap gap-3 rounded-md px-2 [-webkit-touch-callout:none] hover:bg-surface/60 focus-within:bg-surface/60 touch-pan-y data-[mentions-me]:bg-accent/[0.07] data-[mentions-me]:shadow-[inset_2px_0_0_rgb(var(--accent))] data-[reply-ready]:bg-accent/10 ${grouped ? 'py-0.5' : 'pt-2 pb-0.5'}`}
    >
      {grouped ? (
        // Keeps the text aligned with the ungrouped rows above it, and shows
        // the time only on hover or focus so the column is not a wall of
        // timestamps; always, where nothing can hover to find it.
        <span className="w-8 shrink-0 pt-0.5 text-right text-[10px] text-faint opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {formatTime(message.createdAt)}
        </span>
      ) : (
        <span className="mt-0.5 inline-flex shrink-0 items-start self-start">
          <StoryRing userId={message.authorId} name={message.authorName} inline>
            <Avatar name={message.authorName} seed={message.authorId} avatar={avatar} size="md" />
          </StoryRing>
        </span>
      )}

      <div className="min-w-0 flex-1">
        {grouped ? null : (
          <AuthorLine workspaceId={workspaceId} message={message} status={status} facts={facts} />
        )}

        {/*
         * Rendered as text, never as markup. Message bodies are the most
         * directly attacker-controlled strings in the product: anything that
         * interpreted them as HTML would be stored XSS against every member
         * of the workspace. `whitespace-pre-wrap` keeps the author's line
         * breaks without parsing anything, and `break-words` stops a pasted
         * URL from widening the column past the viewport.
         */}
        {/* The mark is a colour; this says it. */}
        {mentionsMe ? <span className="sr-only">Mentions you. </span> : null}
        {message.replyTo ? <ReplyQuote quote={message.replyTo} /> : null}
        {editing ? (
          <EditMessage workspaceId={workspaceId} message={message} onDone={onEditDone} />
        ) : message.body ? (
          <MessageWords workspaceId={workspaceId} message={message} />
        ) : null}
        {message.image ? <MessagePicture image={message.image} by={message.authorName} /> : null}
        {message.ask ? <AskMark workspaceId={workspaceId} ask={message.ask} myId={myId} /> : null}
        <MessageReactions workspaceId={workspaceId} message={message} canReact={canReact} />
      </div>

      <div data-message-actions className="contents">
        <AskFromMessage workspaceId={workspaceId} message={message} myId={myId} />
        {message.body ? (
          <IssueFromMessage workspaceId={workspaceId} messageId={message.id} />
        ) : null}
      </div>
      <MessageActions
        workspaceId={workspaceId}
        message={message}
        canReact={canReact}
        canEdit={editable && !editing}
        canPin={canPin}
        deletable={deletable}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </div>
  );
}

/** A message's words, marked when edited or pinned; a few emoji alone are shown large. */
function MessageWords({ workspaceId, message }: { workspaceId: string; message: ChatMessage }) {
  return (
    <p className={messageWordsLook(message.body)}>
      <MessageBody workspaceId={workspaceId} body={message.body} />
      {message.editedAt ? (
        <span
          className="ml-1.5 text-[10px] text-faint"
          title={`Edited ${formatExact(message.editedAt)}`}
        >
          (edited)
        </span>
      ) : null}
      {message.pinnedAt ? <PinnedMark at={message.pinnedAt} /> : null}
    </p>
  );
}

/** Who wrote a message and when: their name (their local time on a hover), status and the time. */
function AuthorLine({
  workspaceId,
  message,
  status,
  facts,
}: {
  workspaceId: string;
  message: ChatMessage;
  status: UserStatus | null;
  facts: PersonFacts;
}) {
  return (
    <p className="flex items-baseline gap-2">
      <Link
        href={personHref(workspaceId, message.authorId)}
        // What they do, their bio and their local time on a hover, so a late message is seen as one.
        title={personTitle(message.authorName, facts, new Date())}
        className="rounded text-sm font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {message.authorName}
      </Link>
      <StatusEmoji status={status} />
      <time
        dateTime={message.createdAt}
        title={formatExact(message.createdAt)}
        className="text-[10px] text-faint"
      >
        {formatTime(message.createdAt)}
      </time>
    </p>
  );
}

/** A message's actions, floating over the row's corner. */
function MessageActions({
  workspaceId,
  message,
  canReact,
  canEdit,
  canPin,
  deletable,
  onEdit,
  onDelete,
}: {
  workspaceId: string;
  message: ChatMessage;
  canReact: boolean;
  canEdit: boolean;
  canPin: boolean;
  deletable: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  // A pointer opens these with a right click or a long press (MessageMenu),
  // which presses them here; a keyboard tabs to them, and they show while
  // focused, floating over the row's corner, so they are never a silent trap.
  return (
    <div
      data-message-actions
      className="pointer-events-none absolute right-1 top-0 z-10 flex -translate-y-1/2 items-center gap-0.5 whitespace-nowrap rounded-md border border-line bg-raised px-0.5 opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100"
    >
      {canReact ? (
        // The menu has its own row of reactions.
        <span data-proxy-skip className="contents">
          <ReactPicker workspaceId={workspaceId} message={message} />
        </span>
      ) : null}
      <ReplyButton message={message} />
      {canEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="rounded px-1.5 py-0.5 text-[10px] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          Edit
        </button>
      ) : null}
      <RemindMe workspaceId={workspaceId} about="message" id={message.id} subtle />
      {canPin ? <PinButton workspaceId={workspaceId} message={message} /> : null}
      <SaveButton workspaceId={workspaceId} message={message} />
      <MarkUnreadButton message={message} />
      <CopyMessageText message={message} />
      <CopyMessageLink workspaceId={workspaceId} message={message} />
      {/* Asked once more first: a right click puts Delete near the pointer. */}
      <DeleteButton
        allowed={deletable}
        kind="message"
        name={quotePreview(message.body || 'a picture')}
        onConfirm={() => onDelete()}
        menuLabel="Delete"
        className="rounded px-1"
      />
    </div>
  );
}

/**
 * A picture posted to the room (B2), or sent in a direct message: shown at a size that leaves the
 * conversation readable, opening full size in a new tab. Its width and
 * height are known, so the transcript does not jump as it loads.
 */
export function MessagePicture({
  image,
  by,
}: {
  image: { url: string; width: number; height: number };
  by: string;
}) {
  const src = `${BASE_URL}${image.url}`;
  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      className="mt-1 inline-block max-w-full overflow-hidden rounded-lg border border-line bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {/* biome-ignore lint/performance/noImgElement: members-only bytes with the session cookie */}
      <img
        src={src}
        alt={`Shared by ${by}`}
        width={image.width}
        height={image.height}
        loading="lazy"
        decoding="async"
        className="block h-auto max-h-64 w-auto max-w-full object-contain"
      />
    </a>
  );
}
