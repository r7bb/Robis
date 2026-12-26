'use client';

import { StatusBadge } from '../../components/ui/badges.tsx';
import { useBoardStates } from './use-board-states.ts';

/**
 * An issue's status as a badge, by the name of its board's own status
 * while it is in one (read once for the board, however many show it).
 */
export function BoardStatusBadge({
  workspaceId,
  issue,
}: {
  workspaceId: string;
  issue: {
    projectId: string;
    status: Parameters<typeof StatusBadge>[0]['status'];
    stateId?: string | null;
  };
}) {
  const { states } = useBoardStates(workspaceId, issue.projectId);
  const own = issue.stateId ? states.find((state) => state.id === issue.stateId) : undefined;
  return <StatusBadge status={issue.status} own={own?.category === issue.status ? own : null} />;
}
