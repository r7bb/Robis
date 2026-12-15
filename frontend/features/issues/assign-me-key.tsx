'use client';

import type { IssuePriority } from '@robis/shared';
import { useEffect, useRef } from 'react';
import { assigneeSeen, assignMeNext, type SentAssignee } from '../../lib/board-keys.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useOnIssueKey, useOnIssuePriorityKey } from './use-issue-keys.ts';

/**
 * I on an issue's page: it goes to you, or, yours already, you come off it,
 * as I does on a board card. Only where the assignee may be changed; draws
 * nothing, the Assignee field shows the change. A second I before the page
 * reads again acts on what the first sent, not on the issue as drawn.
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
  const sent = useRef<SentAssignee | undefined>(undefined);
  // The page has read again: what it shows now is believed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the assignee drawn changes
  useEffect(() => {
    sent.current = undefined;
  }, [assigneeId]);
  useOnIssueKey('assign-me', () => {
    if (!canEdit || !me) return;
    const to = assignMeNext(assigneeSeen(assigneeId, sent.current), me);
    sent.current = { from: assigneeId, to };
    onAssign(to);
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
