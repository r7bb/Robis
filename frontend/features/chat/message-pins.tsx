'use client';

import { contracts, plainWords } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../lib/time.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { reveal } from '../../lib/use-scroll-to-hash.ts';
import { ReplyQuoteLine } from './message-reply.tsx';
import type { ChatMessage } from './types.ts';

/** Under the room's messages key, so every message event reads the pins again too. */
const pinsKey = (workspaceId: string, channelId: string) =>
  ['messages', workspaceId, channelId, 'pins'] as const;

/** A room's pins, the latest pinned first. */
function usePins(workspaceId: string, channelId: string | null) {
  return useQuery({
    queryKey: pinsKey(workspaceId, channelId ?? 'none'),
    queryFn: () =>
      call(contracts['channels.pins'], {
        params: { workspaceId, channelId: channelId as string },
      }),
    enabled: channelId !== null,
  });
}

/** Pin a message to its room for everyone, or take the pin off. */
export function PinButton({ workspaceId, message }: { workspaceId: string; message: ChatMessage }) {
  const queryClient = useQueryClient();
  const pinned = message.pinnedAt !== null;
  const { t } = useT();
  const toggle = useMutation({
    mutationFn: () =>
      call(contracts[pinned ? 'messages.unpin' : 'messages.pin'], {
        params: { workspaceId, messageId: message.id },
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['messages', workspaceId, message.channelId] }),
  });
  return (
    <button
      type="button"
      onClick={() => toggle.mutate()}
      disabled={toggle.isPending}
      title={toggle.error ? (toggle.error as Error).message : undefined}
      className={`rounded px-1.5 py-0.5 text-[0.625rem] hover:text-content disabled:opacity-50 ${
        toggle.error ? 'text-danger-soft' : 'text-faint'
      }`}
    >
      {pinned ? t('chat.unpin') : t('chat.pin')}
    </button>
  );
}

/** "Pinned" beside a message's words, with when as its tooltip. */
export function PinnedMark({ at }: { at: string }) {
  const { t } = useT();
  return (
    <span
      className="ml-1.5 text-[0.625rem] text-accent-soft"
      title={t('chat.pinnedAt', { when: formatExact(at) })}
    >
      {t('chat.pinned')}
    </span>
  );
}

/**
 * The room's pins, from the chat's header: a count when there are any,
 * opening the list; choosing one goes to it in the conversation.
 */
export function PinnedList({
  workspaceId,
  channelId,
}: {
  workspaceId: string;
  channelId: string | null;
}) {
  const pins = usePins(workspaceId, channelId);
  const [open, setOpen] = useState(false);
  const { t } = useT();
  // The pin chosen, gone to once the list has closed and handed focus back.
  const [goTo, setGoTo] = useState<string | null>(null);
  useEffect(() => {
    if (open || !goTo) return;
    const target = document.getElementById(`message-${goTo}`);
    if (target) reveal(target);
    setGoTo(null);
  }, [open, goTo]);
  const count = pins.data?.pins.length ?? 0;
  if (count === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('chat.pinnedCount', { count })}
      </button>
      {open && pins.data ? (
        <PinsDialog pins={pins.data.pins} onChoose={setGoTo} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** A pinned message as the list shows it: a room's or a direct conversation's. */
type Pin = Pick<ChatMessage, 'id' | 'authorName' | 'body' | 'replyTo'> & {
  pinnedByName: string | null;
};

/** The pins, as a list to choose one from; the chosen one is gone to once it closes. */
export function PinsDialog({
  pins,
  onChoose,
  onClose,
  title,
}: {
  pins: readonly Pin[];
  onChoose: (id: string) => void;
  onClose: () => void;
  /** The heading; a room's pins by default. */
  title?: string;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const { t } = useT();
  const titleId = useId();
  function go(id: string) {
    onChoose(id);
    leave();
  }
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(30rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {title ?? t('chat.pinnedHere')}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('chat.close')}
        </button>
      </div>
      <ul className="divide-y divide-line">
        {pins.map((pin) => (
          <li key={pin.id}>
            <button
              type="button"
              onClick={() => go(pin.id)}
              className="block w-full px-5 py-3 text-left transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
            >
              <span className="block text-xs text-faint">
                <span className="font-medium text-content">{pin.authorName}</span>
                {pin.pinnedByName ? ` · ${t('chat.pinnedBy', { name: pin.pinnedByName })}` : null}
              </span>
              {pin.replyTo ? <ReplyQuoteLine quote={pin.replyTo} /> : null}
              <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap break-words text-sm text-muted">
                {plainWords(pin.body) || t('chat.aPicture')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
