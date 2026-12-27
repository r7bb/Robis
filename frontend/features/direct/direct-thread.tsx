'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { awayNotice } from '../../lib/time-off.ts';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { TypingLine } from '../chat/chat-view.tsx';
import { Composer } from '../chat/composer.tsx';
import { MenuTip } from '../chat/message-menu.tsx';
import { ReplyBar } from '../chat/message-reply.tsx';
import { useTyping } from '../chat/use-typing.ts';
import { DirectHuddleStrip } from '../huddles/huddle-bar.tsx';
import { useRemindAfterSend } from '../reminders/use-answer-reminders.ts';
import { DirectHeader } from './direct-header.tsx';
import {
  closedBecause,
  conversationName,
  type DirectMessage,
  flattenDirect,
} from './direct-model.ts';
import { DirectTranscript } from './direct-transcript.tsx';
import {
  useConversation,
  useDirectChanges,
  useDirectMessages,
  useDirectReaders,
  useMarkDirectRead,
  useMarkDirectUnread,
  useSendDirect,
  useSendDirectPicture,
} from './use-direct.ts';

/**
 * One conversation: who it is with, what was said, and the box to answer.
 * Unsent words are not kept on the device, as a room's are: a private
 * conversation's drafts stay in the box and nowhere else.
 */
export function DirectThread({
  workspaceId,
  conversationId,
  onBack,
}: {
  workspaceId: string;
  conversationId: string;
  /** On a phone, back to the list. */
  onBack: () => void;
}) {
  const { t, locale } = useT();
  const conversation = useConversation(workspaceId, conversationId);
  const history = useDirectMessages(workspaceId, conversationId);
  const send = useSendDirect(workspaceId, conversationId);
  const picture = useSendDirectPicture(workspaceId, conversationId);
  const remindNoAnswer = useRemindAfterSend(workspaceId, 'direct');
  const changes = useDirectChanges(workspaceId, conversationId);
  const markRead = useMarkDirectRead(workspaceId);
  const markUnread = useMarkDirectUnread(workspaceId, conversationId);
  const typing = useTyping(conversationId, true);
  const avatars = useMemberAvatars();
  const online = useOnline();
  const me = useMyId();
  const messages = flattenDirect(history.data?.pages);
  const newest = messages.at(-1)?.id;
  const readers = useDirectReaders(workspaceId, conversationId, newest);
  const { mutate: markReadNow } = markRead;
  const [answering, setAnswering] = useState<DirectMessage | null>(null);
  // Only while the message answered is still there to answer.
  const replyingTo = messages.find((m) => m.id === answering?.id) ?? null;

  // Read once it is open and whenever something new arrives while it is.
  useEffect(() => {
    if (!newest || document.visibilityState !== 'visible') return;
    markReadNow(conversationId);
  }, [newest, conversationId, markReadNow]);

  const details = conversation.data?.conversation;
  if (conversation.isError || history.isError) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p role="alert" className="text-sm text-muted">
          {t('direct.notHere')}
        </p>
      </div>
    );
  }

  const name = details ? conversationName(details, locale) : '';
  const closed = details ? closedBecause(details, locale) : null;
  // Open to new words, and so to a huddle.
  const open = Boolean(details) && !closed;
  // Set aside to come back to: closed, so opening it later is what reads it.
  const leaveUnread = (message: DirectMessage) =>
    markUnread.mutate(message.id, { onSuccess: onBack });
  const reply = (message: DirectMessage) => {
    setAnswering(message);
    document.querySelector<HTMLTextAreaElement>('[data-direct-box] textarea')?.focus();
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface" aria-label={name}>
      <DirectHeader
        workspaceId={workspaceId}
        conversationId={conversationId}
        name={name}
        details={details}
        onBack={onBack}
        onLeft={onBack}
        open={open}
      />
      <DirectHuddleStrip conversationId={conversationId} open={open} label={name} />

      <DirectTranscript
        workspaceId={workspaceId}
        messages={messages}
        avatars={avatars}
        hasOlder={Boolean(history.hasNextPage)}
        loadingOlder={history.isFetchingNextPage}
        onLoadOlder={() => history.fetchNextPage({ cancelRefetch: false })}
        me={me}
        open={open}
        {...whoIsIn(details)}
        readers={readers}
        loaded={history.isSuccess}
        sending={onItsWay(send)}
        changes={changes}
        onReply={reply}
        onMarkUnread={leaveUnread}
        start={
          history.isSuccess ? (
            <div className="mx-auto mb-3 max-w-md rounded-xl bg-raised px-4 py-3 text-center shadow-sm">
              <p className="text-sm font-medium text-content">{name}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{t('direct.start')}</p>
            </div>
          ) : null
        }
      />

      <TypingLine names={typing.names} />
      {markUnread.isError ? (
        <p role="alert" className="px-4 pb-1 text-xs text-danger-soft">
          {t('direct.markUnreadFailed')}
        </p>
      ) : null}

      {closed ? (
        <p className="border-t border-line bg-raised px-4 py-3 text-xs text-muted">{closed}</p>
      ) : (
        <div data-direct-box>
          <AwayInConversation workspaceId={workspaceId} details={details} me={me} />
          <MenuTip />
          <Composer
            key={`direct:${conversationId}`}
            workspaceId={workspaceId}
            channelName={name}
            label={name}
            disabled={!details || !online}
            offline={!online}
            sending={send.isPending}
            error={sendFailure(
              send.error ?? picture.error,
              t('direct.sendFailed'),
              remindNoAnswer.failure,
            )}
            above={
              replyingTo ? (
                <ReplyBar message={replyingTo} onCancel={() => setAnswering(null)} />
              ) : null
            }
            onEscape={replyingTo ? () => setAnswering(null) : undefined}
            onTyping={typing.typed}
            onPicture={(image) => picture.mutate(image)}
            sendingPicture={picture.isPending}
            offerNoAnswer
            onSend={(body, noAnswer) => {
              send.mutate(
                { body, replyToId: replyingTo?.id },
                { onSuccess: (answer) => remindNoAnswer.sent(answer.message.id, noAnswer) },
              );
              setAnswering(null);
            }}
          />
        </div>
      )}
    </section>
  );
}

const NO_PEOPLE: readonly { id: string; name: string }[] = [];

/** Whether names head the others' bubbles, and who they are, once the conversation is known. */
function whoIsIn(
  details: { isGroup: boolean; people: { id: string; name: string }[] } | undefined,
) {
  return { group: details?.isGroup ?? false, people: details?.people ?? NO_PEOPLE };
}

/** The words of a message on its way, shown as your bubble until the server answers. */
function onItsWay(send: { isPending: boolean; variables?: { body: string } }): string | null {
  return send.isPending ? (send.variables?.body ?? null) : null;
}

/** Over the box: the others still in it who are away, from the days they gave. */
function AwayInConversation({
  workspaceId,
  details,
  me,
}: {
  workspaceId: string;
  details: { people: { id: string; name: string; left: boolean }[] } | undefined;
  me: string | null;
}) {
  const { people: members } = usePeople(workspaceId);
  const { locale } = useT();
  const others = (details?.people ?? []).filter((person) => person.id !== me && !person.left);
  const away = awayNotice(
    others.map((person) => ({ name: person.name, timeOff: members.get(person.id)?.timeOff })),
    localToday(),
    locale,
  );
  return away ? <p className="px-4 pt-2 text-xs text-muted">{away}</p> : null;
}

/** Why a message did not go, in words for the person who wrote it; else what else went wrong. */
function sendFailure(
  error: Error | null,
  offline: string,
  otherwise: string | null = null,
): string | null {
  if (!error) return otherwise;
  if (error instanceof ApiError) return error.message;
  return offline;
}
