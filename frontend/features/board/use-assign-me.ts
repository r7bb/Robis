'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { call } from '../../lib/api.ts';
import { assigneeSeen, assignMeNext, type SentAssignee } from '../../lib/board-keys.ts';

/**
 * I on a board card: it goes to you, or, yours already, you come off it.
 * Through the issue's own update, as the Assignee field does, then the
 * board is read again; null until it is known who you are. A second I
 * before that read acts on what the first sent, not on the card as drawn.
 */
export function useAssignToMe(
  workspaceId: string,
  me: string | null,
  refresh: () => Promise<void>,
): ((card: { id: string; assigneeId: string | null }) => void) | null {
  // What each card was last sent, until the board has read again after it.
  const sent = useRef(new Map<string, SentAssignee>());
  const assign = useMutation({
    mutationFn: ({ id, entry }: { id: string; entry: SentAssignee }) =>
      call(contracts['issues.update'], {
        params: { workspaceId, issueId: id },
        body: { assigneeId: entry.to },
      }),
    onSettled: async (_answer, _error, { id, entry }) => {
      try {
        await refresh();
      } finally {
        // The board now shows what the server holds; a later I's entry stays.
        if (sent.current.get(id) === entry) sent.current.delete(id);
      }
    },
  });
  if (!me) return null;
  return (card) => {
    const from = card.assigneeId;
    const entry = { from, to: assignMeNext(assigneeSeen(from, sent.current.get(card.id)), me) };
    sent.current.set(card.id, entry);
    assign.mutate({ id: card.id, entry });
  };
}
