'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { moveDue } from './due-drag.ts';

type Week = ResponseOf<(typeof contracts)['calendar.week']>;

/**
 * Move an issue's due day from the week: it moves at once on screen, is
 * saved as an ordinary edit, and goes back where it was if the save is
 * refused. The week is read again either way.
 */
export function useDueMove(workspaceId: string, weekKey: QueryKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dueOn }: { id: string; dueOn: string }) =>
      call(contracts['issues.update'], { params: { workspaceId, issueId: id }, body: { dueOn } }),
    onMutate: async ({ id, dueOn }) => {
      await queryClient.cancelQueries({ queryKey: weekKey });
      const before = queryClient.getQueryData<Week>(weekKey);
      queryClient.setQueryData<Week>(weekKey, (week) =>
        week ? { ...week, issues: moveDue(week.issues, id, dueOn) } : week,
      );
      return { before };
    },
    onError: (_error, _move, context) => {
      if (context?.before) queryClient.setQueryData(weekKey, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: weekKey }),
  });
}
