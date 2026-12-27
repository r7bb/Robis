'use client';

import type { AnswerReminderChoice, Avatar as AvatarRef } from '@robis/shared';
import { can, type Role } from '@robis/shared';
import { useCallback, useMemo, useState } from 'react';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { chatDraftBox } from '../../lib/kept-draft.ts';
import { useOnline } from '../../lib/use-online.ts';
import { Summarise } from '../assist/summarise.tsx';
import { RoomHuddleStrip } from '../huddles/huddle-bar.tsx';
import { useRemindAfterSend } from '../reminders/use-answer-reminders.ts';
import type { ChatDraft } from '../workspace/chat-controls.tsx';
import { useAlsoSend } from './also-send.tsx';
import { Composer } from './composer.tsx';
import { MarkUnreadProvider } from './mark-unread.tsx';
import { MessageList } from './message-list.tsx';
import { MenuTip } from './message-menu.tsx';
import { ReplyProvider, useReplying } from './message-reply.tsx';
import { usePollPanel } from './poll-form.tsx';
import { ScheduledStrip, useScheduleMessage } from './scheduled.tsx';
import type { ChannelSummary } from './types.ts';
import { typingLine } from './typing-line.ts';
import { UndoSend } from './undo-send.tsx';
import {
  flattenMessages,
  useDeleteMessage,
  useMessages,
  useSendMessage,
  useSendPicture,
} from './use-chat.ts';
import { useReadPlace, useRoomReaders } from './use-reads.ts';
import { useTyping } from './use-typing.ts';

/** A channel this busy is worth a summary (D3), where assistance is on. */
const CHANNEL_SUMMARY_FROM = 10;

/** The words of a message sent and not yet answered for, shown as your bubble meanwhile. */
function onItsWay(
  send: { isPending: boolean; variables?: { body: string } },
  otherwise: string | null = null,
): string | null {
  return send.isPending ? (send.variables?.body ?? null) : otherwise;
}

/** Turn a thrown value into something worth showing a person; else what else went wrong. */
function messageFor(error: unknown, otherwise: string | null, failed: string): string | null {
  if (!error) return otherwise;
  if (error instanceof ApiError) return error.message;

  return failed;
}

/**
 * One channel's transcript and its composer, docked under the board.
 *
 * Which channel is selected is decided by the frame above this, so the view
 * can be dropped anywhere a channel id is available and has no opinion about
 * navigation.
 */
export function ChatView({
  workspaceId,
  channel,
  role,
  currentUserId,
  avatars,
  showHeader = true,
  draft = null,
  onDraftUsed,
}: {
  workspaceId: string;
  channel: ChannelSummary | null;
  role: Role;
  currentUserId: string | null;
  /** Each member's picture, by user id, from the roster the frame already holds. */
  avatars?: ReadonlyMap<string, AvatarRef>;
  /** Off in the dock, whose own bar already names the room. */
  showHeader?: boolean;
  /** Text put in the message box from elsewhere (Discuss). */
  draft?: ChatDraft | null;
  onDraftUsed?: () => void;
}) {
  const channelId = channel?.id ?? null;
  const { t } = useT();

  const history = useMessages(workspaceId, channelId);
  const typing = useTyping(channelId);
  // Chat is online only (C8): nothing typed here is kept for later.
  const online = useOnline();
  const send = useSendMessage(workspaceId, channelId);
  const picture = useSendPicture(workspaceId, channelId);
  const remove = useDeleteMessage(workspaceId, channelId);
  // The message just sent, while it can still be taken back, and its words put back after.
  const [justSent, setJustSent] = useState<{ id: string; body: string } | null>(null);
  const [restored, setRestored] = useState<ChatDraft | null>(null);
  const forgetSent = useCallback(() => setJustSent(null), []);
  const schedule = useScheduleMessage(workspaceId, channelId);
  const remindNoAnswer = useRemindAfterSend(workspaceId, 'room');
  const canWrite = Boolean(channel) && can(role, 'message:create') && online;
  const poll = usePollPanel(workspaceId, channel, canWrite);

  const messages = flattenMessages(history.data?.pages);
  const place = useReadPlace(workspaceId, channelId, messages.at(-1)?.id);
  const readers = useRoomReaders(workspaceId, channelId, messages.at(-1)?.id);
  const reply = useReplying(channel, can(role, 'message:create') && online, messages);
  const also = useAlsoSend({
    workspaceId,
    here: channelId,
    replying: Boolean(reply.replyToId),
    pollOpen: Boolean(poll.toggle?.open),
    disabled: !canWrite,
  });
  const markUnread = useMemo(
    () => ({ me: currentUserId, markUnreadFrom: place.markUnreadFrom }),
    [currentUserId, place.markUnreadFrom],
  );

  return (
    <section ref={poll.view} className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      {showHeader ? (
        <RoomHeader workspaceId={workspaceId} channel={channel} busy={messages.length} />
      ) : null}
      <RoomHuddleStrip room={channel} />

      {history.isError ? (
        <div className="flex-1 px-4 py-6">
          <p role="alert" className="text-sm text-danger-soft">
            {t('chat.loadFailed')}
          </p>
          {/* A dropped connection is the usual cause, so asking again is the way on. */}
          <button
            type="button"
            onClick={() => history.refetch()}
            disabled={history.isFetching}
            className="mt-3 min-h-9 rounded-md border border-line bg-raised px-3 text-xs font-medium text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
          >
            {history.isFetching ? t('chat.trying') : t('chat.tryAgain')}
          </button>
        </div>
      ) : (
        <ReplyProvider value={reply.start}>
          <MarkUnreadProvider value={markUnread}>
            <MessageList
              // A channel of its own each time, so another's messages never count as arriving.
              key={channelId}
              workspaceId={workspaceId}
              messages={messages}
              loaded={history.isSuccess}
              currentUserId={currentUserId}
              avatars={avatars}
              canModerate={can(role, 'message:delete_any')}
              canReact={can(role, 'message:create')}
              canPin={can(role, 'message:pin')}
              canRecordDecision={can(role, 'decision:propose')}
              newSince={place.since}
              onDelete={(messageId) => remove.mutate(messageId)}
              // Never a second request for a page already on its way.
              onLoadOlder={() => history.fetchNextPage({ cancelRefetch: false })}
              hasOlder={Boolean(history.hasNextPage)}
              loadingOlder={history.isFetchingNextPage}
              readers={readers}
              sending={onItsWay(send, also.sending)}
            />
          </MarkUnreadProvider>
        </ReplyProvider>
      )}

      {messages.length > 0 ? <MenuTip /> : null}
      <TypingLine names={typing.names} />
      <ScheduledStrip workspaceId={workspaceId} channelId={channelId} />
      {poll.panel}
      <UndoSend
        sent={justSent}
        onExpire={forgetSent}
        onUndo={() => {
          if (!justSent) return;
          remove.mutate(justSent.id);
          setRestored({ text: justSent.body, at: Date.now() });
          setJustSent(null);
        }}
      />
      <Composer
        // Its own key: MessageList beside it is keyed by the channel id, and two
        // siblings sharing a key make React draw children twice.
        key={`composer:${channel?.id ?? 'none'}`}
        workspaceId={workspaceId}
        draftBox={channel ? chatDraftBox(channel.id) : null}
        onTyping={typing.typed}
        channelName={channel?.name ?? ''}
        disabled={!canWrite}
        offline={!online}
        sending={send.isPending || also.pending}
        error={messageFor(
          send.error ?? also.error ?? picture.error ?? schedule.error,
          remindNoAnswer.failure,
          t('chat.sendFailed'),
        )}
        onSchedule={also.unlessSeveral((body, at) => schedule.mutateAsync({ body, at }))}
        offerNoAnswer
        poll={poll.toggle}
        tools={also.button}
        onSend={sendFromBox({
          send,
          also,
          reply,
          remindNoAnswer,
          onSent: setJustSent,
          onRefused: (body) => setRestored({ text: body, at: Date.now() }),
        })}
        above={
          <>
            {reply.bar}
            {also.bar}
          </>
        }
        onEscape={reply.escape}
        onPicture={(image) => picture.mutate(image)}
        sendingPicture={picture.isPending}
        draft={restored ?? draft}
        onDraftUsed={() => {
          setRestored(null);
          onDraftUsed?.();
        }}
      />
    </section>
  );
}

/**
 * The box's Send: the same words to every room picked with Also send to, or
 * to this room alone, as a reply when one is being written.
 */
function sendFromBox({
  send,
  also,
  reply,
  remindNoAnswer,
  onSent,
  onRefused,
}: {
  send: ReturnType<typeof useSendMessage>;
  also: ReturnType<typeof useAlsoSend>;
  reply: ReturnType<typeof useReplying>;
  remindNoAnswer: ReturnType<typeof useRemindAfterSend>;
  /** A message sent to this room alone, which can still be taken back. */
  onSent: (sent: { id: string; body: string }) => void;
  /** Words several rooms refused, to put back in the box. */
  onRefused: (body: string) => void;
}) {
  return (body: string, noAnswer: AnswerReminderChoice | null) => {
    if (also.several) {
      send.reset();
      also.send(body, {
        here: (messageId) => remindNoAnswer.sent(messageId, noAnswer),
        refused: () => onRefused(body),
      });
      return;
    }
    also.reset();
    send.mutate(
      { body, replyToId: reply.replyToId },
      {
        onSuccess: (answer, asked) => {
          onSent({ id: answer.message.id, body });
          reply.sent(asked.replyToId);
          remindNoAnswer.sent(answer.message.id, noAnswer);
        },
      },
    );
  };
}

/** The room's name and topic, with a summary once it is busy enough to want one. */
function RoomHeader({
  workspaceId,
  channel,
  busy,
}: {
  workspaceId: string;
  channel: ChannelSummary | null;
  /** How many messages are loaded. */
  busy: number;
}) {
  const { t } = useT();
  return (
    <header className="flex items-baseline gap-3 border-b border-line px-4 py-3">
      <h2 className="truncate text-sm font-semibold text-content">
        <span className="text-faint">#</span>
        {channel?.name ?? t('chat.noRoom')}
      </h2>

      {channel?.topic ? <p className="truncate text-xs text-faint">{channel.topic}</p> : null}
      {channel && busy >= CHANNEL_SUMMARY_FROM ? (
        <span className="ml-auto shrink-0">
          <Summarise
            workspaceId={workspaceId}
            kind="channel"
            id={channel.id}
            sourceHref={(source) => `#message-${source}`}
          />
        </span>
      ) : null}
    </header>
  );
}

/**
 * Who else is typing here, said once and quietly, after three dots that
 * bounce in turn while they type, as every messaging app shows it; nothing
 * shows when nobody is.
 */
export function TypingLine({ names }: { names: readonly string[] }) {
  const { locale } = useT();
  const line = typingLine(names, locale);
  return (
    <p aria-live="polite" className="h-5 px-4 text-xs text-faint">
      {line ? (
        <span className="typing-line">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" data-typing-dots className="inline-flex items-center gap-0.5">
              <span className="size-1 rounded-full bg-current" />
              <span className="size-1 rounded-full bg-current" />
              <span className="size-1 rounded-full bg-current" />
            </span>
            {line}
          </span>
        </span>
      ) : null}
    </p>
  );
}
