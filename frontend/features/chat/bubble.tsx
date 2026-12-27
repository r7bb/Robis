'use client';

import { CheckIcon, ChecksIcon } from '@phosphor-icons/react';
import type { Avatar as AvatarRef, UserStatus } from '@robis/shared';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { personHref } from '../../lib/links.ts';
import { memberNameClass } from '../../lib/member-colour.ts';
import { hasMessageBlocks } from '../../lib/message-marks.ts';
import { type PersonFacts, personTitle } from '../../lib/person-title.ts';
import { formatExact, formatTime } from '../../lib/time.ts';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { StoryRing } from '../stories/story-ring.tsx';
import { messageWordsLook } from './big-emoji.ts';
import { MessageBody } from './message-body.tsx';
import { PinnedMark } from './message-pins.tsx';
import type { Delivery } from './receipts.ts';

/**
 * The parts of a message bubble that a room (message-row.tsx) and a direct
 * conversation (direct/direct-bubble.tsx) share, so the two draw alike:
 * the row, the bubble and its tail, the face beside a run's first bubble,
 * the name in its owner's colour, the time and ticks in the corner, and
 * reactions that pop in.
 */

/** Who wrote a message: enough to name them and draw their face. */
type Author = { authorId: string; authorName: string };

/** What the corner of a bubble says: when it was sent, and whether it was changed or pinned. */
type Stamped = { createdAt: string; editedAt: string | null; pinnedAt: string | null };

/**
 * One message's row, as chat apps on the web draw a group: yours on the
 * right in the lime family, everyone else's on the left on a raised card,
 * their face beside the first of a run, level with their name and the
 * bubble's point, so the three read as one. The row stays the full width of the
 * list: a long press, a right click and a swipe to reply all find it
 * (`[data-message-row]`), wherever the bubble is.
 */
export function BubbleRow({
  messageId,
  author,
  avatar,
  mine,
  first,
  editing,
  mentionsMe = false,
  name,
  under,
  tools,
  children,
}: {
  messageId: string;
  author: Author;
  avatar: AvatarRef;
  /** Your own: on the right, lime. */
  mine: boolean;
  /** The first of its run: it carries the tail, the name when one is shown, and the author's face. */
  first: boolean;
  /** Its words open to change now: the bubble takes the full width. */
  editing: boolean;
  /** It @names the reader: the bubble is ringed. */
  mentionsMe?: boolean;
  /** The author's name line at the top of the bubble, when it is shown. */
  name: ReactNode;
  /** Under the bubble: its reactions, and on your newest who has read it. */
  under: ReactNode;
  /** What may be done with it, floating over the row's empty side. */
  tools: ReactNode;
  /** What the bubble holds under the name. */
  children: ReactNode;
}) {
  return (
    <div
      data-message-row
      data-message-id={messageId}
      data-mentions-me={mentionsMe || undefined}
      data-mine={mine || undefined}
      className={`group relative flex flex-wrap items-end gap-x-2 rounded-xl px-1 [-webkit-touch-callout:none] touch-pan-y data-[reply-ready]:bg-accent/10 ${mine ? 'flex-row-reverse' : ''} ${first ? 'pt-2' : 'pt-0.5'}`}
    >
      {mine ? null : <FaceSlot author={author} avatar={avatar} shown={first} />}

      <div
        className={`flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%] ${mine ? 'items-end' : 'items-start'} ${editing ? 'w-full' : ''}`}
      >
        <div data-bubble className={bubbleLook(mine, first, editing)}>
          {first ? <BubbleTail mine={mine} /> : null}
          {name}
          {children}
        </div>
        {under}
      </div>

      {tools}
    </div>
  );
}

/** A bubble's classes: lime and on the right for yours, raised for theirs, squared where its tail is. */
function bubbleLook(mine: boolean, first: boolean, editing: boolean): string {
  const fill = mine ? 'bg-bubble-mine' : 'bg-raised';
  const corner = first ? (mine ? 'rounded-tr-none' : 'rounded-tl-none') : '';
  return `relative min-w-[4.5rem] max-w-full rounded-2xl px-3 pt-1.5 pb-1.5 text-content shadow-sm group-data-[mentions-me]:ring-1 group-data-[mentions-me]:ring-accent-soft ${fill} ${corner} ${editing ? 'w-full' : ''}`;
}

/** Beside someone else's bubbles: the same left edge for every one, their face by the first of a run. */
function FaceSlot({
  author,
  avatar,
  shown,
}: {
  author: Author;
  avatar: AvatarRef;
  shown: boolean;
}) {
  return (
    <span className="inline-flex w-8 shrink-0 self-start">
      {shown ? (
        <StoryRing userId={author.authorId} name={author.authorName} inline>
          <Avatar name={author.authorName} seed={author.authorId} avatar={avatar} size="md" />
        </StoryRing>
      ) : null}
    </span>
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
export function BubbleMeta({ message, delivery }: { message: Stamped; delivery: Delivery | null }) {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] leading-none text-faint">
      {message.editedAt ? (
        <span data-edited title={t('chat.editedAt', { when: formatExact(message.editedAt) })}>
          {t('chat.edited')}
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

/** The time on a line of its own, for a bubble whose last part is not words to tuck it beside. */
export function MetaLine({ meta }: { meta: ReactNode }) {
  return <span className="mt-0.5 flex justify-end">{meta}</span>;
}

const TICK_WORDS: Record<Delivery, MessageKey> = {
  sending: 'chat.tick.sending',
  delivered: 'chat.tick.delivered',
  read: 'chat.tick.read',
};

/** One tick on its way, two once the server has it, two in the accent once read. */
export function Ticks({ delivery }: { delivery: Delivery }) {
  const Icon = delivery === 'sending' ? CheckIcon : ChecksIcon;
  const { t } = useT();
  return (
    <span
      title={t(TICK_WORDS[delivery])}
      className={`inline-flex ${delivery === 'read' ? 'text-accent-soft' : ''}`}
    >
      <Icon aria-hidden="true" weight="bold" className="h-3 w-3" />
      <span className="sr-only">{t(TICK_WORDS[delivery])}</span>
    </span>
  );
}

/**
 * A message's words, a few emoji alone shown large. The time sits in the
 * bubble's corner; an invisible copy of it ends the last line, so the
 * words never run under it.
 */
export function BubbleWords({
  workspaceId,
  body,
  meta,
}: {
  workspaceId: string;
  body: string;
  /** The time to tuck in after the last line; null when it has a line of its own. */
  meta: ReactNode | null;
}) {
  const Words = hasMessageBlocks(body) ? 'div' : 'p';
  return (
    <>
      {/*
       * Rendered as text, never as markup (MessageBody). Message bodies are
       * the most directly attacker-controlled strings in the product, and
       * `whitespace-pre-wrap break-words` keeps the author's line breaks
       * and stops a pasted address widening the column. Code, a quote or
       * a list is a block of its own, so words with one are not a `<p>`.
       */}
      <Words className={messageWordsLook(body, 'text-content')}>
        <MessageBody workspaceId={workspaceId} body={body} />
        {meta ? (
          <span aria-hidden="true" className="invisible ml-2 inline-block align-baseline">
            {meta}
          </span>
        ) : null}
      </Words>
      {meta ? <span className="absolute right-3 bottom-1.5">{meta}</span> : null}
    </>
  );
}

/** Who wrote a run of messages, in their own colour: their name (their local time on a hover) and status. */
export function AuthorLine({
  workspaceId,
  author,
  avatar,
  status,
  facts,
}: {
  workspaceId: string;
  author: Author;
  avatar: AvatarRef;
  status: UserStatus | null;
  facts: PersonFacts;
}) {
  const { locale } = useT();
  return (
    <p className="flex items-baseline gap-1.5">
      <Link
        href={personHref(workspaceId, author.authorId)}
        // What they do, their bio and their local time on a hover, so a late message is seen as one.
        title={personTitle(author.authorName, facts, new Date(), locale)}
        className={`rounded text-[13px] font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${memberNameClass(author.authorId, avatar)}`}
      >
        {author.authorName}
      </Link>
      <StatusEmoji status={status} />
    </p>
  );
}

/**
 * The reactions under a bubble. When a new kind lands on it while it is
 * shown, the row is drawn afresh so its chips pop in (chat.css); what was
 * there on opening stays still.
 */
export function GrowingReactions({ kinds, children }: { kinds: number; children: ReactNode }) {
  const seen = useRef(kinds);
  const [grew, setGrew] = useState(0);
  useEffect(() => {
    if (kinds > seen.current) setGrew((times) => times + 1);
    seen.current = kinds;
  }, [kinds]);
  return (
    <div key={grew} data-bubble-reactions data-grew={grew > 0 || undefined}>
      {children}
    </div>
  );
}
