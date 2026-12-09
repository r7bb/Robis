'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { assignMeNext } from '../../lib/board-keys.ts';

/**
 * I on a board card: it goes to you, or, yours already, you come off it.
 * Through the issue's own update, as the Assignee field does, then the
 * board is read again; null until it is known who you are.
 */
export function useAssignToMe(
  workspaceId: string,
  me: string | null,
  refresh: () => Promise<void>,
): ((card: { id: string; assigneeId: string | null }) => void) | null {
  const assign = useMutation({
    mutationFn: ({ id, assigneeId }: { id: string; assigneeId: string | null }) =>
      call(contracts['issues.update'], {
        params: { workspaceId, issueId: id },
        body: { assigneeId },
      }),
    onSettled: () => void refresh(),
  });
  if (!me) return null;
  return (card) => assign.mutate({ id: card.id, assigneeId: assignMeNext(card.assigneeId, me) });
}
