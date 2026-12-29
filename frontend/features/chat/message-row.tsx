'use client';

import type { Avatar as AvatarRef, UserStatus } from '@robis/shared';
import type { ReactNode } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { BASE_URL } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { PersonFacts } from '../../lib/person-title.ts';
import { quotePreview } from '../../lib/quote-preview.ts';
import { AskFromMessage } from '../asks/ask-from-message.tsx';
import { AskMark } from '../asks/ask-mark.tsx';
import { IssueFromMessage } from '../assist/issue-from-message.tsx';
import { RecordDecisionLink } from '../decisions/decision-parts.tsx';
import { NoAnswerButton, NoAnswerMark } from '../reminders/no-answer.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { messageWordsLook } from './big-emoji.ts';
import {
  AuthorLine,
  BubbleMeta,
  BubbleRow,
  BubbleWords,
  GrowingReactions,
  MetaLine,
  Ticks,
} from './bubble.tsx';
import { CopyMessageLink, CopyMessageText } from './copy-message-link.tsx';
import { MarkUnreadButton } from './mark-unread.tsx';
import { EditMessage } from './message-edit.tsx';
import { PinButton } from './message-pins.tsx';
import { MessageReactions, ReactPicker } from './message-reactions.tsx';
import { ReplyButton, ReplyQuote } from './message-reply.tsx';
import { SaveButton } from './message-save.tsx';
import { PollCard } from './poll-card.tsx';
import { type Delivery, type RoomReader, readByLine } from './receipts.ts';
import { nameShown } from './runs.ts';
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
  canRecordDecision = false,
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
  /** May record this message as where a decision came from. */
  canRecordDecision?: boolean;
  onDelete: () => void;
  /** The author's status, beside their name. */
  status: UserStatus | null;
  /** What the author's name says when pointed at: what they do, their bio, their local time. */
  facts: PersonFacts;
}) {
  const first = !grouped;
  return (
    <BubbleRow
      messageId={message.id}
      author={message}
      avatar={avatar}
      mine={mine}
      first={first}
      editing={editing}
      mentionsMe={mentionsMe}
      name={
        nameShown({ first, mine, group: true }) ? (
          <AuthorLine
            workspaceId={workspaceId}
            author={message}
            avatar={avatar}
            status={status}
            facts={facts}
          />
        ) : null
      }
      under={
        <>
          <GrowingReactions kinds={message.reactions?.length ?? 0}>
            <MessageReactions workspaceId={workspaceId} message={message} canReact={canReact} />
          </GrowingReactions>
          {mine ? <NoAnswerMark workspaceId={workspaceId} messageId={message.id} /> : null}
          {receipt}
        </>
      }
      tools={
        <>
          <div data-message-actions className="contents">
            <AskFromMessage workspaceId={workspaceId} message={message} myId={myId} />
            {message.body ? (
              <IssueFromMessage workspaceId={workspaceId} messageId={message.id} />
            ) : null}
            {canRecordDecision && message.body ? (
              <RecordDecisionLink
                workspaceId={workspaceId}
                kind="message"
                refId={message.id}
                className="self-start whitespace-nowrap rounded px-1.5 py-0.5 text-[0.625rem] text-faint opacity-0 transition-opacity hover:text-content focus-visible:opacity-100"
              />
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
        </>
      }
    >
      <BubbleBody
        workspaceId={workspaceId}
        message={message}
        myId={myId}
        canClose={deletable}
        delivery={delivery}
        editing={editing}
        onEditDone={onEditDone}
        mentionsMe={mentionsMe}
      />
    </BubbleRow>
  );
}

/**
 * What a bubble holds under the name: the quote, the words (or their
 * editor), or a poll with its question; a picture, an ask, the time.
 */
function BubbleBody({
  workspaceId,
  message,
  myId,
  canClose,
  delivery,
  editing,
  onEditDone,
  mentionsMe,
}: {
  workspaceId: string;
  message: ChatMessage;
  myId: string | null;
  /** Yours, or you may take down any message: a poll may be closed from here. */
  canClose: boolean;
  delivery: Delivery | null;
  editing: boolean;
  onEditDone: () => void;
  mentionsMe: boolean;
}) {
  const { t } = useT();
  const meta = <BubbleMeta message={message} delivery={delivery} />;
  // Words last in the bubble: the time tucks in beside their last line.
  const tucked =
    Boolean(message.body) && !editing && !message.image && !message.ask && !message.poll;
  return (
    <>
      {/* The mark is a colour; this says it. */}
      {mentionsMe ? <span className="sr-only">{t('chat.mentionsYou')} </span> : null}
      {message.replyTo ? <ReplyQuote quote={message.replyTo} /> : null}
      <BubbleText
        workspaceId={workspaceId}
        message={message}
        canClose={canClose}
        editing={editing}
        onEditDone={onEditDone}
        meta={tucked ? meta : null}
      />
      {message.image ? <MessagePicture image={message.image} by={message.authorName} /> : null}
      {message.ask ? <AskMark workspaceId={workspaceId} ask={message.ask} myId={myId} /> : null}
      {/* Nothing to tuck the time in beside: it gets a line of its own. */}
      {tucked ? null : <MetaLine meta={meta} />}
    </>
  );
}

/** A bubble's words: a poll with its question, the words' editor, or the words themselves. */
function BubbleText({
  workspaceId,
  message,
  canClose,
  editing,
  onEditDone,
  meta,
}: {
  workspaceId: string;
  message: ChatMessage;
  canClose: boolean;
  editing: boolean;
  onEditDone: () => void;
  /** The time to tuck in after the words' last line, or null. */
  meta: ReactNode | null;
}) {
  if (message.poll) {
    return (
      <PollCard
        workspaceId={workspaceId}
        channelId={message.channelId}
        messageId={message.id}
        question={message.body}
        poll={message.poll}
        canClose={canClose}
      />
    );
  }
  if (editing) {
    return <EditMessage workspaceId={workspaceId} message={message} onDone={onEditDone} />;
  }
  if (!message.body) return null;
  return <BubbleWords workspaceId={workspaceId} body={message.body} meta={meta} />;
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
  const { t, locale } = useT();
  if (readers.length === 0) return null;
  const names = readers.map((reader) => nameOf(reader.userId));
  return (
    <p
      data-read-receipt
      title={t('chat.readBy', { names: names.join(', ') })}
      className="mt-1 flex items-center gap-1.5 rounded-full bg-surface/80 py-0.5 pr-2 pl-0.5 text-[0.6875rem] text-faint"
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
      {readByLine(names, locale)}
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
          <span className="ml-2 inline-flex translate-y-0.5 text-[0.625rem] text-faint">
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
  /** The reader wrote it: only its author may be reminded if no one answers. */
  mine: boolean;
  canReact: boolean;
  canEdit: boolean;
  canPin: boolean;
  deletable: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useT();
  // A pointer opens these with a right click or a long press (MessageMenu),
  // which presses them here; a keyboard tabs to them, and they show while
  // focused, floating over the side the bubble leaves empty, so they are
  // never a silent trap and never hide the words. Held to the row's width,
  // on a second line where the row is narrow (the chat beside a board), so
  // the conversation never scrolls sideways.
  return (
    <div
      data-message-actions
      className={`pointer-events-none absolute top-0 z-10 flex max-w-[calc(100%-0.5rem)] -translate-y-1/2 flex-wrap items-center gap-0.5 rounded-md [&_button]:whitespace-nowrap border border-line bg-raised px-0.5 opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 ${mine ? 'left-1' : 'right-1'}`}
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
          className="rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('chat.edit')}
        </button>
      ) : null}
      <RemindMe workspaceId={workspaceId} about="message" id={message.id} subtle />
      {mine ? (
        <NoAnswerButton workspaceId={workspaceId} place="room" messageId={message.id} />
      ) : null}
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
        menuLabel={t('chat.delete')}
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
  const { t } = useT();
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
        alt={t('post.sharedBy', { name: by })}
        width={image.width}
        height={image.height}
        loading="lazy"
        decoding="async"
        className="block h-auto max-h-64 w-auto max-w-full object-contain"
      />
    </a>
  );
}
