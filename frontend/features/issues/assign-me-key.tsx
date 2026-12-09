'use client';

import { assignMeNext } from '../../lib/board-keys.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

/**
 * I on an issue's page: it goes to you, or, yours already, you come off it,
 * as I does on a board card. Only where the assignee may be changed; draws
 * nothing, the Assignee field shows the change.
 */
export function AssignMeKey({
  canEdit,
  assigneeId,
  onAssign,
}: {
  canEdit: boolean;
  assigneeId: string | null;
  onAssign: (assigneeId: string | null) => void;
}) {
  const me = useMyId();
  useOnIssueKey('assign-me', () => {
    if (canEdit && me) onAssign(assignMeNext(assigneeId, me));
  });
  return null;
}
