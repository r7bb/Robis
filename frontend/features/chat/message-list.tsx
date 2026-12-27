'use client';

import { type Avatar as AvatarRef, type MessageReaction, plainWords } from '@robis/shared';
import { Fragment, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { EmptyView } from '../../components/empty-view.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDaySeparator, isSameDay } from '../../lib/time.ts';
import { useArrivals } from '../../lib/use-arrivals.ts';
import { useMemberFacts, useMemberStatuses } from '../../lib/use-member-avatars.ts';
import { usePeople } from '../../lib/use-people.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import {
  EDIT_LAST_MESSAGE,
  firstUnread,
  hasEditableWords,
  JUMP_AFTER_PX,
  jumpAfter,
  lastOwnMessage,
  namesMe,
} from './chat-place.ts';
import { MessageMenu, useMenuKeys } from './message-menu.tsx';
import { useReactTo } from './message-reactions.tsx';
import { useReplyStart } from './message-reply.tsx';
import { MessageRow, ReadReceipt, SendingBubble } from './message-row.tsx';
import { deliveryOf, newestOwnId, type RoomReader, readersOf } from './receipts.ts';
import { placeInRun } from './runs.ts';
import type { ChatMessage } from './types.ts';
import { type OlderPage, useSeekMessage } from './use-seek-message.ts';
import { useSwipeReply } from './use-swipe-reply.ts';
import { WALLPAPER_STYLE } from './wallpaper.ts';
import './chat.css';

/**
 * The transcript, as a messaging app draws one: bubbles over the Robis
 * wallpaper, yours on the right, everyone else's on the left.
 *
 * Two pieces of grouping do most of the work of making a chat log readable:
 * a date separator when the day changes, and runs of consecutive messages
 * from one person (runs.ts), which carry the name and the face only once.
 * Without them every line carries the same header and the eye has nothing
 * to anchor on.
 */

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
  canRecordDecision = false,
  newSince,
  onDelete,
  onLoadOlder,
  hasOlder,
  loadingOlder,
  loaded = true,
  readers = [],
  sending = null,
}: {
  workspaceId: string;
  messages: ChatMessage[];
  currentUserId: string | null;
  avatars?: ReadonlyMap<string, AvatarRef>;
  canModerate: boolean;
  canReact: boolean;
  /** May pin and unpin messages here: members and up. */
  canPin?: boolean;
  /** May record a message as a decision's source: members and up. */
  canRecordDecision?: boolean;
  /** How far the reader had read on opening the room; null when nothing was new. */
  newSince: string | null;
  onDelete: (messageId: string) => void;
  /** Load the next older page; settles to how it went, so a search can wait for it. */
  onLoadOlder: () => Promise<OlderPage>;
  hasOlder: boolean;
  loadingOlder: boolean;
  /** Its history has come, so what turns up from now on arrived live. */
  loaded?: boolean;
  /** How far each other member has read, for the ticks and "Read by". */
  readers?: readonly RoomReader[];
  /** Words you sent that the server has not answered for yet, shown as your bubble. */
  sending?: string | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  /** The column of messages, watched for growth while the reader is at the end. */
  const messagesColumn = useRef<HTMLDivElement>(null);
  const firstNewId = firstUnread(messages, newSince, currentUserId);
  const { t } = useT();
  const menuKeys = useMenuKeys();
  // The message whose words are open to change: one at a time, opened by Edit or by Up in the empty box.
  const [editingId, setEditingId] = useState<string | null>(null);
  const statuses = useMemberStatuses();
  // The reader's own @name, so a message naming them is marked.
  const { people } = usePeople(workspaceId);
  const myHandle = (currentUserId && people.get(currentUserId)?.username) || null;
  const facts = useMemberFacts();
  const newestMine = newestOwnId(messages, currentUserId);
  const nameOf = (userId: string) => people.get(userId)?.name ?? t('chat.preview.someone');
  // Ticks on each of yours; who has read it under the newest of yours only.
  const deliveryFor = (message: ChatMessage) =>
    message.authorId === currentUserId ? deliveryOf(message.createdAt, readers) : null;
  const receiptFor = (message: ChatMessage) =>
    message.id === newestMine ? (
      <ReadReceipt
        readers={readersOf(message.createdAt, readers)}
        nameOf={nameOf}
        avatars={avatars}
      />
    ) : null;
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
    document.querySelector<HTMLTextAreaElement>('textarea[data-message-box^="#"]')?.focus();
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
    // Marked while the reader scrolls, so the day stuck at the top shows
    // only then and steps aside once they stop (chat.css).
    const moving = () => {
      element.dataset.scrolling = '';
    };
    const still = () => {
      delete element.dataset.scrolling;
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener('scroll', moving, { passive: true });
    element.addEventListener('scrollend', still);
    keep.observe(column);
    // And the list's own height: something drawn under it after it opened
    // (a tip, the reply bar, a message waiting to send) shortens it, which
    // would leave the newest message hidden below the fold.
    keep.observe(element);
    return () => {
      element.removeEventListener('scroll', onScroll);
      element.removeEventListener('scroll', moving);
      element.removeEventListener('scrollend', still);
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
    <div
      data-chat-wallpaper
      style={WALLPAPER_STYLE}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      <div
        ref={scroller}
        data-chat-list
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-3 sm:px-[max(0.75rem,5%)]"
      >
        <div ref={messagesColumn} className="flex min-h-full shrink-0 flex-col justify-end">
          {quotedMissing ? (
            <p
              role="status"
              className="mx-auto mb-3 rounded-full bg-raised px-3 py-1 text-center text-xs text-faint shadow-sm"
            >
              {t('chat.tooFarBack')}
            </p>
          ) : null}
          {hasOlder ? (
            <div className="mb-3 text-center">
              <button
                type="button"
                onClick={() => void onLoadOlder()}
                disabled={loadingOlder}
                className="rounded-full border border-line bg-raised px-3 py-1 text-xs text-muted shadow-sm transition-colors hover:border-accent-soft hover:text-content disabled:opacity-50"
              >
                {loadingOlder ? t('chat.loading') : t('chat.loadEarlier')}
              </button>
            </div>
          ) : null}

          {messages.length > 0 ? null : loaded ? (
            <div className="mx-auto max-w-md pt-8">
              <EmptyView view="messages" />
            </div>
          ) : (
            <LoadingMessages />
          )}

          {menuKeys.note}
          <ol {...menuKeys.list}>
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const run = placeInRun(messages, index);
              const newDay = !previous || !isSameDay(previous.createdAt, message.createdAt);
              const mine = message.authorId === currentUserId;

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
                      grouped={!run.first}
                      mine={mine}
                      delivery={deliveryFor(message)}
                      receipt={receiptFor(message)}
                      deletable={canModerate || mine}
                      editable={mine && hasEditableWords(message)}
                      editing={editingId === message.id}
                      onEdit={() => setEditingId(message.id)}
                      onEditDone={stopEditing}
                      canReact={canReact}
                      canPin={canPin}
                      canRecordDecision={canRecordDecision}
                      onDelete={() => onDelete(message.id)}
                      mentionsMe={!mine && namesMe(message.body, myHandle)}
                    />
                  </li>
                </Fragment>
              );
            })}
            {sending ? (
              <li>
                <SendingBubble body={sending} />
              </li>
            ) : null}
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
  const { t, plural } = useT();
  return (
    <button
      type="button"
      onClick={onJump}
      data-jump-latest
      className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-raised px-3 py-1 text-xs font-medium text-content shadow-lg shadow-black/20 transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {fresh > 0 ? plural('chat.newMessages', fresh) : t('chat.backToLatest')}
      </span>
    </button>
  );
}

/** Where what you had not read begins. */
function NewSeparator() {
  const { t } = useT();
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="h-px flex-1 bg-accent/50" />
      <span className="rounded-full bg-raised px-2.5 py-0.5 text-xs font-medium text-accent-soft shadow-sm">
        {t('chat.newMark')}
        <span className="sr-only"> {t('chat.newMarkRest')}</span>
      </span>
      <span className="h-px flex-1 bg-accent/50" />
    </div>
  );
}

/** While the history is on its way: a few quiet rows, not "No messages yet". */
function LoadingMessages() {
  const { t } = useT();
  return (
    <div className="space-y-3 pt-8">
      <p className="sr-only" role="status">
        {t('chat.loadingMessages')}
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
  const { t } = useT();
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
            ? `${message.authorName}: ${plainWords(message.body)}`
            : t('chat.preview.picture', { who: message.authorName })}
        </p>
      ))}
    </div>
  );
}

/**
 * The day the messages under it were sent, as a small card in the middle,
 * as WhatsApp and Telegram float theirs. It holds to the top of the list
 * while that day is read; the next day's slides over it. Stuck there, it
 * shows while the reader scrolls and fades once they stop, so it does not
 * sit over a message (where the browser can tell it is stuck).
 */
export function DaySeparator({ at }: { at: string }) {
  return (
    <li
      data-day-separator
      // A card with no band behind it: the messages pass under it, as in WhatsApp.
      className="pointer-events-none sticky top-0 z-10 flex justify-center py-3"
    >
      <span className="rounded-full bg-raised px-3 py-1 text-xs font-medium text-muted shadow-sm">
        {formatDaySeparator(at)}
      </span>
    </li>
  );
}
