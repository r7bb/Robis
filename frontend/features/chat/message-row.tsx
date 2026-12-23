'use client';

import { CheckIcon, ChecksIcon } from '@phosphor-icons/react';
import type { Avatar as AvatarRef, UserStatus } from '@robis/shared';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { BASE_URL } from '../../lib/api.ts';
import { personHref } from '../../lib/links.ts';
import { memberNameClass } from '../../lib/member-colour.ts';
import { type PersonFacts, personTitle } from '../../lib/person-title.ts';
import { quotePreview } from '../../lib/quote-preview.ts';
import { formatExact, formatTime } from '../../lib/time.ts';
import { AskFromMessage } from '../asks/ask-from-message.tsx';
import { AskMark } from '../asks/ask-mark.tsx';
import { IssueFromMessage } from '../assist/issue-from-message.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { StoryRing } from '../stories/story-ring.tsx';
import { messageWordsLook } from './big-emoji.ts';
import { CopyMessageLink, CopyMessageText } from './copy-message-link.tsx';
import { MarkUnreadButton } from './mark-unread.tsx';
import { MessageBody } from './message-body.tsx';
import { EditMessage } from './message-edit.tsx';
import { PinButton, PinnedMark } from './message-pins.tsx';
import { MessageReactions, ReactPicker } from './message-reactions.tsx';
import { ReplyButton, ReplyQuote } from './message-reply.tsx';
import { SaveButton } from './message-save.tsx';
import { type Delivery, type RoomReader, readByLine } from './receipts.ts';
import type { ChatMessage } from './types.ts';

/**
 * One message as a bubble, as WhatsApp and iMessage draw them: yours on the
 * right in the lime family, everyone else's on the left on a raised card.
 * A run of messages from one person reads as one turn: only its first
 * bubble carries the name (in that person's colour) and a tail, and only
 * its last has their face beside it. The time, and on yours the ticks, sit
 * small in the bubble's corner.
 *
 * The row stays the full width of the list: a long press, a right click and
 * a swipe to reply all find it (`[data-message-row]`), wherever the bubble is.
 */
export function MessageRow({
  workspaceId,
  message,
  myId,
  avatar,
  grouped,
  lastOfRun,
  mine,
  delivery,
  receipt,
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
  /** It @names the reader: the bubble is ringed, as Slack marks the row. */
  mentionsMe?: boolean;
  avatar: AvatarRef;
  /** Not the first of its run: no name, no tail, closer to the one above. */
  grouped: boolean;
  /** The last of its run: the author's face sits beside it. */
  lastOfRun: boolean;
  /** Your own: on the right, lime, with ticks. */
  mine: boolean;
  /** Your own message's ticks; null on anyone else's. */
  delivery: Delivery | null;
  /** Who has read it, under your newest message only. */
  receipt?: ReactNode;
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
  const first = !grouped;
  return (
    <div
      data-message-row
      data-message-id={message.id}
      data-mentions-me={mentionsMe || undefined}
      data-mine={mine || undefined}
      className={`group relative flex flex-wrap items-end gap-x-2 rounded-xl px-1 [-webkit-touch-callout:none] touch-pan-y data-[reply-ready]:bg-accent/10 ${mine ? 'flex-row-reverse' : ''} ${first ? 'pt-2' : 'pt-0.5'}`}
    >
      {mine ? null : <FaceSlot message={message} avatar={avatar} shown={lastOfRun} />}

      <div
        className={`flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%] ${mine ? 'items-end' : 'items-start'} ${editing ? 'w-full' : ''}`}
      >
        <div data-bubble className={bubbleLook(mine, first, editing)}>
          {first ? <BubbleTail mine={mine} /> : null}
          {first && !mine ? (
            <AuthorLine
              workspaceId={workspaceId}
              message={message}
              avatar={avatar}
              status={status}
              facts={facts}
            />
          ) : null}
          <BubbleBody
            workspaceId={workspaceId}
            message={message}
            myId={myId}
            delivery={delivery}
            editing={editing}
            onEditDone={onEditDone}
            mentionsMe={mentionsMe}
          />
        </div>
        <BubbleReactions workspaceId={workspaceId} message={message} canReact={canReact} />
        {receipt}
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
        mine={mine}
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

/** A bubble's classes: lime and on the right for yours, raised for theirs, squared where its tail is. */
function bubbleLook(mine: boolean, first: boolean, editing: boolean): string {
  const fill = mine ? 'bg-bubble-mine' : 'bg-raised';
  const corner = first ? (mine ? 'rounded-tr-none' : 'rounded-tl-none') : '';
  return `relative min-w-[4.5rem] max-w-full rounded-2xl px-3 pt-1.5 pb-1.5 text-content shadow-sm group-data-[mentions-me]:ring-1 group-data-[mentions-me]:ring-accent-soft ${fill} ${corner} ${editing ? 'w-full' : ''}`;
}

/** Beside someone else's bubbles: the same left edge for every one, their face by the last of a run. */
function FaceSlot({
  message,
  avatar,
  shown,
}: {
  message: ChatMessage;
  avatar: AvatarRef;
  shown: boolean;
}) {
  return (
    <span className="mb-0.5 inline-flex w-8 shrink-0 self-end">
      {shown ? (
        <StoryRing userId={message.authorId} name={message.authorName} inline>
          <Avatar name={message.authorName} seed={message.authorId} avatar={avatar} size="md" />
        </StoryRing>
      ) : null}
    </span>
  );
}

/** What a bubble holds under the name: the quote, the words (or their editor), a picture, an ask, the time. */
function BubbleBody({
  workspaceId,
  message,
  myId,
  delivery,
  editing,
  onEditDone,
  mentionsMe,
}: {
  workspaceId: string;
  message: ChatMessage;
  myId: string | null;
  delivery: Delivery | null;
  editing: boolean;
  onEditDone: () => void;
  mentionsMe: boolean;
}) {
  const meta = <BubbleMeta message={message} delivery={delivery} />;
  // Words last in the bubble: the time tucks in beside their last line.
  const tucked = Boolean(message.body) && !editing && !message.image && !message.ask;
  return (
    <>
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
        <MessageWords workspaceId={workspaceId} message={message} meta={tucked ? meta : null} />
      ) : null}
      {message.image ? <MessagePicture image={message.image} by={message.authorName} /> : null}
      {message.ask ? <AskMark workspaceId={workspaceId} ask={message.ask} myId={myId} /> : null}
      {/* Nothing to tuck the time in beside: it gets a line of its own. */}
      {tucked ? null : <span className="mt-0.5 flex justify-end">{meta}</span>}
    </>
  );
}

/**
 * The reactions under a bubble. When a new kind lands on it while it is
 * shown, the row is drawn afresh so its chips pop in; what was there on
 * opening the room stays still.
 */
function BubbleReactions({
  workspaceId,
  message,
  canReact,
}: {
  workspaceId: string;
  message: ChatMessage;
  canReact: boolean;
}) {
  const kinds = message.reactions?.length ?? 0;
  const seen = useRef(kinds);
  const [grew, setGrew] = useState(0);
  useEffect(() => {
    if (kinds > seen.current) setGrew((times) => times + 1);
    seen.current = kinds;
  }, [kinds]);
  return (
    <div key={grew} data-bubble-reactions data-grew={grew > 0 || undefined}>
      <MessageReactions workspaceId={workspaceId} message={message} canReact={canReact} />
    </div>
  );
}

/** The small point at a run's first bubble, toward its author's side, in the bubble's own colour. */
function BubbleTail({ mine }: { mine: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute top-0 h-3 w-2 ${
        mine
          ? '-right-2 bg-bubble-mine [clip-path:polygon(0_0,100%_0,0_100%)]'
          : '-left-2 bg-raised [clip-path:polygon(0_0,100%_0,100%_100%)]'
      }`}
    />
  );
}

/**
 * When it was sent, and whether it was edited or pinned; on your own, its
 * ticks. Small in the bubble's lower corner, as WhatsApp has it.
 */
function BubbleMeta({ message, delivery }: { message: ChatMessage; delivery: Delivery | null }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] leading-none text-faint">
      {message.editedAt ? (
        <span data-edited title={`Edited ${formatExact(message.editedAt)}`}>
          edited
        </span>
      ) : null}
      {message.pinnedAt ? <PinnedMark at={message.pinnedAt} /> : null}
      <time dateTime={message.createdAt} title={formatExact(message.createdAt)}>
        {formatTime(message.createdAt)}
      </time>
      {delivery ? <Ticks delivery={delivery} /> : null}
    </span>
  );
}

const TICK_WORDS: Record<Delivery, string> = {
  sending: 'Sending',
  delivered: 'Delivered',
  read: 'Read',
};

/** One tick on its way, two once the server has it, two in the accent once read. */
function Ticks({ delivery }: { delivery: Delivery }) {
  const Icon = delivery === 'sending' ? CheckIcon : ChecksIcon;
  return (
    <span
      title={TICK_WORDS[delivery]}
      className={`inline-flex ${delivery === 'read' ? 'text-accent-soft' : ''}`}
    >
      <Icon aria-hidden="true" weight="bold" className="h-3 w-3" />
      <span className="sr-only">{TICK_WORDS[delivery]}</span>
    </span>
  );
}

/**
 * A message's words, a few emoji alone shown large. The time sits in the
 * bubble's corner; an invisible copy of it ends the last line, so the
 * words never run under it.
 */
function MessageWords({
  workspaceId,
  message,
  meta,
}: {
  workspaceId: string;
  message: ChatMessage;
  /** The time to tuck in after the last line; null when it has a line of its own. */
  meta: ReactNode | null;
}) {
  return (
    <>
      <p className={messageWordsLook(message.body, 'text-content')}>
        <MessageBody workspaceId={workspaceId} body={message.body} />
        {meta ? (
          <span aria-hidden="true" className="invisible ml-2 inline-block align-baseline">
            {meta}
          </span>
        ) : null}
      </p>
      {meta ? <span className="absolute right-3 bottom-1.5">{meta}</span> : null}
    </>
  );
}

/** Who wrote a run of messages, in their own colour: their name (their local time on a hover) and status. */
function AuthorLine({
  workspaceId,
  message,
  avatar,
  status,
  facts,
}: {
  workspaceId: string;
  message: ChatMessage;
  avatar: AvatarRef;
  status: UserStatus | null;
  facts: PersonFacts;
}) {
  return (
    <p className="flex items-baseline gap-1.5">
      <Link
        href={personHref(workspaceId, message.authorId)}
        // What they do, their bio and their local time on a hover, so a late message is seen as one.
        title={personTitle(message.authorName, facts, new Date())}
        className={`rounded text-[13px] font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${memberNameClass(message.authorId, avatar)}`}
      >
        {message.authorName}
      </Link>
      <StatusEmoji status={status} />
    </p>
  );
}

/** Under your newest message: who has read it, their faces stacked, as iMessage and Messenger say it. */
export function ReadReceipt({
  readers,
  nameOf,
  avatars,
}: {
  readers: readonly RoomReader[];
  nameOf: (userId: string) => string;
  avatars?: ReadonlyMap<string, AvatarRef>;
}) {
  if (readers.length === 0) return null;
  const names = readers.map((reader) => nameOf(reader.userId));
  return (
    <p
      data-read-receipt
      title={`Read by ${names.join(', ')}`}
      className="mt-1 flex items-center gap-1.5 rounded-full bg-surface/80 py-0.5 pr-2 pl-0.5 text-[11px] text-faint"
    >
      <span aria-hidden="true" className="flex -space-x-1.5">
        {readers.slice(0, FACES_SHOWN).map((reader) => (
          <Avatar
            key={reader.userId}
            name={nameOf(reader.userId)}
            seed={reader.userId}
            avatar={avatars?.get(reader.userId) ?? null}
            size="sm"
            className="ring-2 ring-surface"
          />
        ))}
      </span>
      {readByLine(names)}
    </p>
  );
}

/** Faces in a read receipt before it is only a count. */
const FACES_SHOWN = 3;

/** What you just sent, while it is on its way: your bubble with one tick, there before the server answers. */
export function SendingBubble({ body }: { body: string }) {
  return (
    <div data-sending className="flex justify-end px-1 pt-0.5">
      <div className="relative max-w-[85%] rounded-2xl bg-bubble-mine px-3 pt-1.5 pb-1.5 text-content shadow-sm sm:max-w-[75%]">
        <p className={messageWordsLook(body, 'text-content')}>
          {body}
          <span className="ml-2 inline-flex translate-y-0.5 text-[10px] text-faint">
            <Ticks delivery="sending" />
          </span>
        </p>
      </div>
    </div>
  );
}

/** A message's actions, floating over the row's empty side. */
function MessageActions({
  workspaceId,
  message,
  mine,
  canReact,
  canEdit,
  canPin,
  deletable,
  onEdit,
  onDelete,
}: {
  workspaceId: string;
  message: ChatMessage;
  mine: boolean;
  canReact: boolean;
  canEdit: boolean;
  canPin: boolean;
  deletable: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  // A pointer opens these with a right click or a long press (MessageMenu),
  // which presses them here; a keyboard tabs to them, and they show while
  // focused, floating over the side the bubble leaves empty, so they are
  // never a silent trap and never hide the words.
  return (
    <div
      data-message-actions
      className={`pointer-events-none absolute top-0 z-10 flex -translate-y-1/2 items-center gap-0.5 whitespace-nowrap rounded-md border border-line bg-raised px-0.5 opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 ${mine ? 'left-1' : 'right-1'}`}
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
