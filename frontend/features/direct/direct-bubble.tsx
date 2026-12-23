'use client';

import type { Avatar as AvatarRef, UserStatus } from '@robis/shared';
import { type ReactNode, useState } from 'react';
import type { PersonFacts } from '../../lib/person-title.ts';
import {
  AuthorLine,
  BubbleMeta,
  BubbleRow,
  BubbleWords,
  GrowingReactions,
  MetaLine,
} from '../chat/bubble.tsx';
import { ReplyQuote } from '../chat/message-reply.tsx';
import { MessagePicture } from '../chat/message-row.tsx';
import type { Delivery } from '../chat/receipts.ts';
import { nameShown } from '../chat/runs.ts';
import type { DirectMessage } from './direct-model.ts';

/**
 * A direct message as a bubble, drawn as a room's are (chat/bubble.tsx):
 * yours on the right in lime with ticks, theirs on the left with their face
 * by the last of a run. Their name heads a run only in a group; between
 * two people it is plain who wrote it. Text only, never markup.
 */
export function DirectBubble({
  workspaceId,
  message,
  avatar,
  mine,
  first,
  lastOfRun,
  group,
  delivery,
  receipt,
  editing,
  reactions,
  tools,
  status,
  facts,
}: {
  workspaceId: string;
  message: DirectMessage;
  avatar: AvatarRef;
  /** Written by the reader: on the right, lime, with ticks. */
  mine: boolean;
  /** The first of its run: the tail, and in a group the name. */
  first: boolean;
  /** The last of its run: the author's face beside it. */
  lastOfRun: boolean;
  /** Three or more people: the others' runs are headed by their names. */
  group: boolean;
  /** Your own message's ticks; null on anyone else's. */
  delivery: Delivery | null;
  /** Who has read it, under your newest message only. */
  receipt: ReactNode;
  /** In place of its words while they are being changed; null otherwise. */
  editing: ReactNode | null;
  /** The reactions on it, under the bubble. */
  reactions: ReactNode;
  /** What may be done with it, floating over the row's empty side. */
  tools: ReactNode;
  /** The author's status, beside their name. */
  status: UserStatus | null;
  /** What the author's name says when pointed at. */
  facts: PersonFacts;
}) {
  const [unfolded, setUnfolded] = useState(false);
  const folded = message.fromBlocked && !unfolded;
  const meta = <BubbleMeta message={message} delivery={delivery} />;
  // Words last in the bubble: the time tucks in beside their last line.
  const tucked = Boolean(message.body) && editing === null && !message.image && !folded;
  return (
    <BubbleRow
      messageId={message.id}
      author={message}
      avatar={avatar}
      mine={mine}
      first={first}
      lastOfRun={lastOfRun}
      editing={editing !== null}
      name={
        nameShown({ first, mine, group }) ? (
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
          {folded ? null : (
            <GrowingReactions kinds={message.reactions.length}>{reactions}</GrowingReactions>
          )}
          {receipt}
        </>
      }
      tools={tools}
    >
      {message.replyTo ? <ReplyQuote quote={message.replyTo} /> : null}
      {folded ? (
        <Folded onShow={() => setUnfolded(true)} />
      ) : (
        (editing ??
        (message.body ? (
          <BubbleWords workspaceId={workspaceId} body={message.body} meta={tucked ? meta : null} />
        ) : null))
      )}
      {!folded && message.image ? (
        <MessagePicture image={message.image} by={message.authorName} />
      ) : null}
      {/* Nothing to tuck the time in beside: it gets a line of its own. */}
      {tucked ? null : <MetaLine meta={meta} />}
    </BubbleRow>
  );
}

/** In place of a message by someone the reader blocked, until they choose to look. */
function Folded({ onShow }: { onShow: () => void }) {
  return (
    <p className="text-xs text-faint">
      A message from someone you blocked.{' '}
      <button
        type="button"
        onClick={onShow}
        className="rounded text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        Show it
      </button>
    </p>
  );
}
