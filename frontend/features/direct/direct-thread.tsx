'use client';

import { useEffect } from 'react';
import { ApiError } from '../../lib/api.ts';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import { useOnline } from '../../lib/use-online.ts';
import { TypingLine } from '../chat/chat-view.tsx';
import { Composer } from '../chat/composer.tsx';
import { useTyping } from '../chat/use-typing.ts';
import { closedBecause, conversationName, flattenDirect } from './direct-model.ts';
import { DirectTranscript } from './direct-transcript.tsx';
import {
  useConversation,
  useDirectMessages,
  useMarkDirectRead,
  useMuteDirect,
  useSendDirect,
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
  const conversation = useConversation(workspaceId, conversationId);
  const history = useDirectMessages(workspaceId, conversationId);
  const send = useSendDirect(workspaceId, conversationId);
  const markRead = useMarkDirectRead(workspaceId);
  const mute = useMuteDirect(workspaceId, conversationId);
  const typing = useTyping(conversationId, true);
  const avatars = useMemberAvatars();
  const online = useOnline();
  const messages = flattenDirect(history.data?.pages);
  const newest = messages.at(-1)?.id;
  const { mutate: markReadNow } = markRead;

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
          This conversation is not here. It may have closed, or it was never yours to read.
        </p>
      </div>
    );
  }

  const name = details ? conversationName(details) : '';
  const closed = details ? closedBecause(details) : null;

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface" aria-label={name}>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md px-1.5 py-0.5 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:hidden"
          aria-label="Back to conversations"
        >
          ‹
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-content">
          {name || ' '}
        </h2>
        {details ? (
          <MuteButton
            muted={details.muted}
            busy={mute.isPending}
            onToggle={() => mute.mutate(!details.muted)}
          />
        ) : null}
      </header>

      <DirectTranscript
        workspaceId={workspaceId}
        messages={messages}
        avatars={avatars}
        hasOlder={Boolean(history.hasNextPage)}
        loadingOlder={history.isFetchingNextPage}
        onLoadOlder={() => history.fetchNextPage({ cancelRefetch: false })}
        start={
          history.isSuccess ? (
            <div className="mx-auto mb-2 max-w-md py-6 text-center">
              <p className="text-sm font-medium text-content">{name}</p>
              <p className="mt-1 text-xs leading-relaxed text-faint">
                The start of your conversation. Only the people in it read it here; admins and
                owners cannot.
              </p>
            </div>
          ) : null
        }
      />

      <TypingLine names={typing.names} />

      {closed ? (
        <p className="border-t border-line bg-raised px-4 py-3 text-xs text-muted">{closed}</p>
      ) : (
        <Composer
          key={`direct:${conversationId}`}
          workspaceId={workspaceId}
          channelName={name}
          label={name}
          disabled={!details || !online}
          offline={!online}
          sending={send.isPending}
          error={sendFailure(send.error)}
          onTyping={typing.typed}
          onSend={(body) => send.mutate({ body })}
        />
      )}
    </section>
  );
}

/** Why a message did not go, in words for the person who wrote it. */
function sendFailure(error: Error | null): string | null {
  if (!error) return null;
  if (error instanceof ApiError) return error.message;
  return 'Could not send that message. Check your connection and try again.';
}

function MuteButton({
  muted,
  busy,
  onToggle,
}: {
  muted: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      aria-pressed={muted}
      title="A muted conversation still counts unread, but does not tell you"
      className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
    >
      {muted ? 'Unmute' : 'Mute'}
    </button>
  );
}
