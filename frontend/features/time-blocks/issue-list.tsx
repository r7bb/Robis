'use client';

import { contracts, durationText, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import type { DragEvent } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Your open issues here, to plan: drag one onto the week, or press Plan
 * to pick a day and time without dragging. Each says how much of this
 * week is already planned for it.
 */

export type MyIssue = ResponseOf<(typeof contracts)['today.mine']>['issues'][number];

/** What the list carries while one of its issues is dragged. */
const ISSUE_DRAG_TYPE = 'application/x-robis-plan-issue';

export function IssueList({
  workspaceId,
  plannedMinutes,
  onDragIssue,
  onPlan,
}: {
  workspaceId: string;
  /** Minutes planned this week, per issue. */
  plannedMinutes: ReadonlyMap<string, number>;
  onDragIssue: (issue: MyIssue | null) => void;
  onPlan: (issue: MyIssue) => void;
}) {
  const { t } = useT();
  const mine = useQuery({
    // The same list, and the same key, as Today's.
    queryKey: ['today', workspaceId],
    queryFn: () => call(contracts['today.mine'], { params: { workspaceId } }),
  });
  const issues = mine.data?.issues ?? [];

  const start = (issue: MyIssue) => (event: DragEvent<HTMLLIElement>) => {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(ISSUE_DRAG_TYPE, issue.id);
    event.dataTransfer.setData('text/plain', `${issue.key} ${issue.title}`);
    onDragIssue(issue);
  };

  return (
    <section aria-labelledby="plan-issues" className="min-w-0">
      <h2 id="plan-issues" className="mb-2 text-xs font-semibold text-faint">
        {t('myPlan.yourIssues')}
      </h2>
      {mine.isPending ? (
        <p className="text-xs text-faint">{t('myPlan.loading')}</p>
      ) : mine.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('myPlan.loadFailed')}
        </p>
      ) : issues.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">
          {t('myPlan.noIssues')}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {issues.map((issue) => {
            const planned = plannedMinutes.get(issue.id) ?? 0;
            return (
              <li
                key={issue.id}
                draggable
                onDragStart={start(issue)}
                onDragEnd={() => onDragIssue(null)}
                className="group flex cursor-grab items-center gap-2 rounded-xl border border-line bg-raised px-3 py-2 shadow-card transition-colors hover:border-muted/50 active:cursor-grabbing"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[0.6875rem] text-faint">{issue.key}</span>
                  <span className="block truncate text-sm text-content">{issue.title}</span>
                  {planned > 0 ? (
                    <span className="block text-[0.6875rem] text-muted">
                      {t('myPlan.plannedThisWeek', { time: durationText(planned) })}
                    </span>
                  ) : null}
                </span>
                <Button
                  size="sm"
                  aria-label={t('myPlan.planIssue', { key: issue.key })}
                  onClick={() => onPlan(issue)}
                >
                  {t('myPlan.plan')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
