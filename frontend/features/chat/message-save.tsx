'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { ChatMessage } from './types.ts';

/** The saved list's cache key, shared by the Saved page. */
export const savedMessagesKey = (workspaceId: string) => ['saved-messages', workspaceId] as const;

/** Save a message to come back to, or take it off your list; nobody else sees it. */
export function SaveButton({
  workspaceId,
  message,
}: {
  workspaceId: string;
  message: ChatMessage;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const toggle = useMutation({
    mutationFn: () =>
      call(contracts[message.saved ? 'messages.unsave' : 'messages.save'], {
        params: { workspaceId, messageId: message.id },
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: ['messages', workspaceId, message.channelId],
      });
      void queryClient.invalidateQueries({ queryKey: savedMessagesKey(workspaceId) });
    },
  });
  return (
    <button
      type="button"
      onClick={() => toggle.mutate()}
      disabled={toggle.isPending}
      aria-pressed={message.saved}
      title={toggle.error ? (toggle.error as Error).message : undefined}
      className={`rounded px-1.5 py-0.5 text-[0.625rem] hover:text-content disabled:opacity-50 ${
        toggle.error ? 'text-danger-soft' : message.saved ? 'text-accent-soft' : 'text-faint'
      }`}
    >
      {message.saved ? t('chat.saved') : t('chat.save')}
    </button>
  );
}
