'use client';

import {
  type IssuePriority,
  type IssueStatus,
  isClosed,
  resolveBy,
  targetHours,
} from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { spanWords, targetLine } from '../../lib/target-words.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { useResolveTargets } from '../../lib/use-resolve-targets.ts';

/**
 * Under an open issue's priority, when its board (or else the workspace)
 * sets a target for it: when it should be resolved by, or how far past
 * that it is. Nothing once it is done or canceled, or with no target for
 * its priority.
 */
export function ResolveTargetLine({
  workspaceId,
  issue,
}: {
  workspaceId: string;
  issue: {
    projectId: string;
    status: IssueStatus;
    priority: IssuePriority;
    prioritySince?: string | null;
  };
}) {
  const { t, locale } = useT();
  const targets = useResolveTargets(workspaceId, issue.projectId);
  const by = resolveBy(issue, targets);
  const hours = targetHours(targets, issue.priority);
  const now = useMinute(by !== null);
  if (!by || !now || hours === null || isClosed(issue.status)) return null;
  const past = by.getTime() <= now.getTime();
  return (
    <span
      title={t('issue.targetTitle', { span: spanWords(hours, locale) })}
      className={`mt-1 block px-2 pb-1 text-xs tabular-nums ${past ? 'text-danger-soft' : 'text-muted'}`}
    >
      <time dateTime={by.toISOString()}>{targetLine(by, now, locale)}</time>
    </span>
  );
}
