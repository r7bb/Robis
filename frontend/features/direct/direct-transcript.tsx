'use client';

import type { Avatar as AvatarRef } from '@robis/shared';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { formatDaySeparator, formatExact, formatTime, isSameDay } from '../../lib/time.ts';
import { messageWordsLook } from '../chat/big-emoji.ts';
import { MessageBody } from '../chat/message-body.tsx';
import { MessagePicture } from '../chat/message-list.tsx';
import { MessageMenu } from '../chat/message-menu.tsx';
import { PinnedMark } from '../chat/message-pins.tsx';
import { ReplyQuote } from '../chat/message-reply.tsx';
import type { DirectMessage } from './direct-model.ts';
import { ReportDialog } from './direct-safety.tsx';
import { DirectEdit, DirectReactions, DirectTools } from './direct-tools.tsx';
import type { useDirectChanges } from './use-direct.ts';

/**
 * A conversation's words, oldest at the top, as a room's are: a line for
 * each new day, and one name and face over a run of messages from one
 * person close together. Text only, never markup.
 */

/** Consecutive messages group only if they are also this close in time. */
const GROUP_WINDOW_MS = 5 * 60_000;
/** Within this of the end, the reader is reading the latest and stays with it. */
const FOLLOW_WITHIN_PX = 160;

function groupsWith(message: DirectMessage, previous: DirectMessage | undefined): boolean {
  if (!previous || previous.authorId !== message.authorId) return false;
  if (!isSameDay(previous.createdAt, message.createdAt)) return false;
  const gap = new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime();
  return gap < GROUP_WINDOW_MS;
}

export function DirectTranscript({
  workspaceId,
  messages,
  avatars,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  start,
  me,
  open,
  changes,
  onReply,
  onMarkUnread,
}: {
  workspaceId: string;
  messages: DirectMessage[];
  avatars: ReadonlyMap<string, AvatarRef>;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  /** What shows above the first message once nothing older is left. */
  start: ReactNode;
  /** The reader, whose own messages they may change. */
  me: string | null;
  /** The conversation still takes new words, reactions and pins. */
  open: boolean;
  changes: ReturnType<typeof useDirectChanges>;
  onReply: (message: DirectMessage) => void;
  /** Leave the conversation unread from this message, to come back to it. */
  onMarkUnread: (message: DirectMessage) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // The message whose words are open to change: one at a time.
  const [editingId, setEditingId] = useState<string | null>(null);
  // The message being reported, if any.
  const [reportingId, setReportingId] = useState<string | null>(null);
  const reportingAt = messages.findIndex((m) => m.id === reportingId);
  const lastId = messages.at(-1)?.id;
  const landed = useRef(false);

  // Opens on the newest; follows new ones only while the reader is at the end.
  useEffect(() => {
    const element = scroller.current;
    if (!element || !lastId) return;
    const fromEnd = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (!landed.current || fromEnd < FOLLOW_WITHIN_PX) {
      landed.current = true;
      element.scrollTop = element.scrollHeight;
    }
  }, [lastId]);

  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      role="log"
      aria-label="Messages"
      aria-live="polite"
      aria-relevant="additions"
    >
      {hasOlder ? (
        <div className="mb-4 flex justify-center">
          <button
            type="button"
            onClick={onLoadOlder}
            disabled={loadingOlder}
            className="rounded-full border border-line px-3 py-1 text-xs text-muted transition-colors hover:border-accent-soft hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
          >
            {loadingOlder ? 'Loading…' : 'Earlier messages'}
          </button>
        </div>
      ) : (
        start
      )}

      <div ref={column}>
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const newDay = !previous || !isSameDay(previous.createdAt, message.createdAt);
          const grouped = !newDay && groupsWith(message, previous);
          return (
            <Fragment key={message.id}>
              {newDay ? (
                <p className="my-4 flex items-center gap-3 text-[11px] font-medium text-faint">
                  <span className="h-px flex-1 bg-line" aria-hidden />
                  {formatDaySeparator(message.createdAt)}
                  <span className="h-px flex-1 bg-line" aria-hidden />
                </p>
              ) : null}
              <MessageRow
                workspaceId={workspaceId}
                message={message}
                grouped={grouped}
                avatar={avatars.get(message.authorId) ?? null}
                editing={
                  editingId === message.id ? (
                    <DirectEdit
                      message={message}
                      changes={changes}
                      onDone={() => setEditingId(null)}
                    />
                  ) : null
                }
                below={<DirectReactions message={message} open={open} changes={changes} />}
                tools={
                  <DirectTools
                    message={message}
                    mine={message.authorId === me}
                    open={open}
                    changes={changes}
                    onReply={onReply}
                    onEdit={() => setEditingId(message.id)}
                    onReport={() => setReportingId(message.id)}
                    onMarkUnread={() => onMarkUnread(message)}
                  />
                }
              />
            </Fragment>
          );
        })}
      </div>
      {reportingAt >= 0 ? (
        <ReportDialog
          workspaceId={workspaceId}
          message={messages[reportingAt]!}
          before={messages.slice(0, reportingAt)}
          onClose={() => setReportingId(null)}
        />
      ) : null}
      <MessageMenu
        column={column}
        messages={messages}
        onReact={
          open
            ? (messageId, reaction, on) => changes.react.mutate({ messageId, reaction, on })
            : undefined
        }
      />
    </div>
  );
}

function MessageRow({
  workspaceId,
  message,
  grouped,
  avatar,
  editing,
  below,
  tools,
}: {
  workspaceId: string;
  message: DirectMessage;
  grouped: boolean;
  avatar: AvatarRef;
  /** In place of its words while they are being changed. */
  editing: ReactNode;
  /** Under its words: the reactions on it. */
  below: ReactNode;
  /** What may be done with it, floating over its corner. */
  tools: ReactNode;
}) {
  const [unfolded, setUnfolded] = useState(false);
  const folded = message.fromBlocked && !unfolded;
  return (
    <div
      id={`message-${message.id}`}
      data-message-row
      data-message-id={message.id}
      className={`group relative flex gap-3 rounded-md px-2 py-0.5 transition-colors hover:bg-raised/60 ${grouped ? '' : 'mt-3'}`}
    >
      {grouped ? (
        <span className="w-8 shrink-0 pt-0.5 text-right text-[10px] text-faint opacity-0 transition-opacity group-hover:opacity-100">
          {formatTime(message.createdAt)}
        </span>
      ) : (
        <Avatar name={message.authorName} seed={message.authorId} avatar={avatar} size="md" />
      )}
      <div className="min-w-0 flex-1">
        {grouped ? null : (
          <p className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-content">{message.authorName}</span>
            <time
              dateTime={new Date(message.createdAt).toISOString()}
              title={formatExact(message.createdAt)}
              className="text-[11px] text-faint"
            >
              {formatTime(message.createdAt)}
            </time>
          </p>
        )}
        {message.replyTo ? <ReplyQuote quote={message.replyTo} /> : null}
        {folded ? (
          <Folded onShow={() => setUnfolded(true)} />
        ) : (
          <>
            {editing ?? <Words workspaceId={workspaceId} message={message} />}
            {message.image ? (
              <MessagePicture image={message.image} by={message.authorName} />
            ) : null}
            {below}
          </>
        )}
      </div>
      {tools}
    </div>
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

/** A message's words, marked when edited or pinned. */
function Words({ workspaceId, message }: { workspaceId: string; message: DirectMessage }) {
  if (!message.body) {
    return message.pinnedAt ? <PinnedMark at={message.pinnedAt} /> : null;
  }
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
