'use client';

import type { Avatar as AvatarRef } from '@robis/shared';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isSameDay } from '../../lib/time.ts';
import { useArrivals } from '../../lib/use-arrivals.ts';
import { useMemberFacts, useMemberStatuses } from '../../lib/use-member-avatars.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { DaySeparator } from '../chat/message-list.tsx';
import { MessageMenu, useMenuKeys } from '../chat/message-menu.tsx';
import { ReadReceipt, SendingBubble } from '../chat/message-row.tsx';
import { deliveryOf, newestOwnId, type RoomReader, readersOf } from '../chat/receipts.ts';
import { placeInRun } from '../chat/runs.ts';
import { WALLPAPER_STYLE } from '../chat/wallpaper.ts';
import { NoAnswerMark } from '../reminders/no-answer.tsx';
import { DirectBubble } from './direct-bubble.tsx';
import type { DirectMessage } from './direct-model.ts';
import { ReportDialog } from './direct-safety.tsx';
import { DirectEdit, DirectReactions, DirectTools } from './direct-tools.tsx';
import type { useDirectChanges } from './use-direct.ts';
import '../chat/chat.css';

/**
 * A conversation's words, oldest at the top, drawn as a room's are: bubbles
 * over the Robis wallpaper, yours on the right and theirs on the left, a
 * floating card for each new day, and runs of one person's messages close
 * together (chat/runs.ts) that carry the face only once. Text only, never
 * markup.
 */

/** Within this of the end, the reader is reading the latest and stays with it. */
const FOLLOW_WITHIN_PX = 160;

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
  group,
  people,
  readers,
  loaded,
  sending,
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
  /** Three or more people: names head the others' runs. */
  group: boolean;
  /** Everyone in it but the reader, for the names in "Read by". */
  people: readonly { id: string; name: string }[];
  /** How far each other person has read, for the ticks and "Read by". */
  readers: readonly RoomReader[];
  /** Its history has come, so what turns up from now on arrived live. */
  loaded: boolean;
  /** Words you sent that the server has not answered for yet, shown as your bubble. */
  sending: string | null;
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
  const statuses = useMemberStatuses();
  const { t } = useT();
  const menuKeys = useMenuKeys();
  const facts = useMemberFacts();
  // Messages that come in while it is open rise into place; older ones paged in do not.
  const arrived = useArrivals(
    messages.map((message) => message.id),
    loaded,
    'last',
  );
  const newestMine = newestOwnId(messages, me);
  const nameOf = (userId: string) =>
    people.find((person) => person.id === userId)?.name ?? t('chat.preview.someone');

  // Opens on the newest; follows new ones, and your own on their way, only
  // while the reader is at the end.
  useEffect(() => {
    const element = scroller.current;
    if (!element || (!lastId && !sending)) return;
    const fromEnd = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (!landed.current || fromEnd < FOLLOW_WITHIN_PX) {
      landed.current = true;
      element.scrollTop = element.scrollHeight;
    }
  }, [lastId, sending]);
  // A link to one message (from the inbox) opens at it, after the landing above.
  useScrollToHash(messages.length > 0);

  return (
    <div
      data-chat-wallpaper
      style={WALLPAPER_STYLE}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      <div
        ref={scroller}
        data-chat-list
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2 py-3 sm:px-[max(0.75rem,5%)]"
        role="log"
        aria-label={t('direct.messages')}
        aria-live="polite"
        aria-relevant="additions"
      >
        {/* Anchored to the bottom, by the box, while the conversation is short (as a room's). */}
        <div ref={column} className="flex min-h-full shrink-0 flex-col justify-end">
          {hasOlder ? (
            <div className="mb-3 flex justify-center">
              <button
                type="button"
                onClick={onLoadOlder}
                disabled={loadingOlder}
                className="rounded-full border border-line bg-raised px-3 py-1 text-xs text-muted shadow-sm transition-colors hover:border-accent-soft hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                {loadingOlder ? t('chat.loading') : t('direct.earlier')}
              </button>
            </div>
          ) : (
            start
          )}

          {menuKeys.note}
          <ol {...menuKeys.list}>
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const newDay = !previous || !isSameDay(previous.createdAt, message.createdAt);
              const run = placeInRun(messages, index);
              const mine = message.authorId === me;
              return (
                <Fragment key={message.id}>
                  {newDay ? <DaySeparator at={message.createdAt} /> : null}
                  <li
                    id={`message-${message.id}`}
                    data-arrived={arrived(message.id) || undefined}
                    className="scroll-mt-16"
                  >
                    <DirectBubble
                      workspaceId={workspaceId}
                      message={message}
                      avatar={avatars.get(message.authorId) ?? null}
                      mine={mine}
                      first={run.first}
                      group={group}
                      delivery={mine ? deliveryOf(message.createdAt, readers) : null}
                      receipt={
                        message.id === newestMine ? (
                          <ReadReceipt
                            readers={readersOf(message.createdAt, readers)}
                            nameOf={nameOf}
                            avatars={avatars}
                          />
                        ) : null
                      }
                      status={statuses.get(message.authorId) ?? null}
                      facts={facts.get(message.authorId) ?? {}}
                      editing={
                        editingId === message.id ? (
                          <DirectEdit
                            message={message}
                            changes={changes}
                            onDone={() => setEditingId(null)}
                          />
                        ) : null
                      }
                      reactions={
                        <>
                          <DirectReactions message={message} open={open} changes={changes} />
                          {mine ? (
                            <NoAnswerMark workspaceId={workspaceId} messageId={message.id} />
                          ) : null}
                        </>
                      }
                      tools={
                        <DirectTools
                          workspaceId={workspaceId}
                          message={message}
                          mine={mine}
                          open={open}
                          changes={changes}
                          onReply={onReply}
                          onEdit={() => setEditingId(message.id)}
                          onReport={() => setReportingId(message.id)}
                          onMarkUnread={() => onMarkUnread(message)}
                        />
                      }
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
      </div>
    </div>
  );
}
