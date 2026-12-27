'use client';

import { contracts, type HandoffStatus } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** The hand-offs of one issue, and the agents it may go to: one query for the strip and the dialog. */
export function useHandoffs(workspaceId: string, issueId: string) {
  return useQuery({
    queryKey: ['handoffs', workspaceId, issueId],
    queryFn: () => call(contracts['handoffs.forIssue'], { params: { workspaceId, issueId } }),
  });
}

const OPEN: readonly HandoffStatus[] = ['queued', 'picked_up'];

/** Whether a hand-off is still with its agent. */
export const isOpen = (status: HandoffStatus) => OPEN.includes(status);
