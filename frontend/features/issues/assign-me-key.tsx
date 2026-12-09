'use client';

import type { IssuePriority } from '@robis/shared';
import { assignMeNext } from '../../lib/board-keys.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useOnIssueKey, useOnIssuePriorityKey } from './use-issue-keys.ts';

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

/**
 * P then a number on an issue's page or its peek: its priority, as on a
 * board card (1 urgent to 4 low, 0 none). Only where it may be changed;
 * draws nothing, the Priority field shows the change.
 */
export function PriorityKey({
  canEdit,
  priority,
  onPriority,
}: {
  canEdit: boolean;
  priority: IssuePriority;
  onPriority: (priority: IssuePriority) => void;
}) {
  useOnIssuePriorityKey((next) => {
    if (canEdit && next !== priority) onPriority(next);
  });
  return null;
}
