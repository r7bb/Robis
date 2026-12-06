'use client';

import { contracts, MESSAGE_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import type { ChatMessage } from './types.ts';

/**
 * Your own message's words, changed in place: Enter saves, Shift-Enter
 * starts a new line, Escape leaves them as they were. The room refreshes
 * from the event the change sends, and here.
 */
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
  const [words, setWords] = useState(message.body);
  const save = useMutation({
    mutationFn: (body: string) =>
      call(contracts['messages.update'], {
        params: { workspaceId, messageId: message.id },
        body: { body },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['messages', workspaceId, message.channelId],
      });
      onDone();
    },
  });

  function submit() {
    const body = words.trim();
    if (!body || save.isPending) return;
    if (body === message.body) {
      onDone();
      return;
    }
    save.mutate(body);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      // Kept to this field: Escape here leaves the edit, not the chat panel.
      event.preventDefault();
      event.stopPropagation();
      onDone();
    } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <div className="mt-1">
      <textarea
        // biome-ignore lint/a11y/noAutofocus: Edit was chosen to change these words; the caret belongs in them
        autoFocus
        aria-label="Edit your message"
        value={words}
        maxLength={MESSAGE_MAX_LENGTH}
        rows={Math.min(6, words.split('\n').length + 1)}
        onChange={(event) => setWords(event.target.value)}
        onKeyDown={onKeyDown}
        className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <div className="mt-1 flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={submit}
          disabled={save.isPending || !words.trim()}
          className="rounded-md bg-accent px-2.5 py-1 font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-md px-2 py-1 text-muted hover:text-content"
        >
          Cancel
        </button>
        <span className="text-faint">Enter to save, Esc to cancel</span>
      </div>
      {save.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(save.error as Error).message || 'That did not save. Try again.'}
        </p>
      ) : null}
    </div>
  );
}
