'use client';

import { contracts, MESSAGE_MAX_LENGTH } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { InlineEdit } from '../../components/inline-edit.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { ChatMessage } from './types.ts';

/** Your own message's words, changed in place; the room refreshes from the event it sends, and here. */
export function EditMessage({
  workspaceId,
  message,
  onDone,
}: {
  workspaceId: string;
  message: ChatMessage;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  return (
    <InlineEdit
      initial={message.body}
      label={t('chat.editYours')}
      maxLength={MESSAGE_MAX_LENGTH}
      onDone={onDone}
      onSave={async (body) => {
        await call(contracts['messages.update'], {
          params: { workspaceId, messageId: message.id },
          body: { body },
        });
        await queryClient.invalidateQueries({
          queryKey: ['messages', workspaceId, message.channelId],
        });
      }}
    />
  );
}
