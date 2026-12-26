'use client';

import { contracts, durationText } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMinute } from '../../lib/use-minute.ts';
import { type RunningTimer, timerMinutes } from './plan-model.ts';

/**
 * A timer started from a block: how long it has run, and Stop and log,
 * which logs that time on the issue for today through the issue's own time
 * tracking (the same entry the issue page's Time spent makes), or Discard.
 */
export function TimerBar({
  workspaceId,
  timer,
  onDone,
}: {
  workspaceId: string;
  timer: RunningTimer;
  onDone: (logged: { issueKey: string; minutes: number } | null) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const now = useMinute();
  const minutes = timerMinutes(timer.startedAt, (now ?? new Date()).getTime());
  const log = useMutation({
    mutationFn: (logged: number) =>
      call(contracts['time.log'], {
        params: { workspaceId, issueId: timer.issueId },
        body: { minutes: logged, spentOn: localToday() },
      }),
    onSuccess: (next, logged) => {
      queryClient.setQueryData(['issue-time', workspaceId, timer.issueId], next);
      onDone({ issueKey: timer.issueKey, minutes: logged });
    },
  });

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised px-3 py-2 text-sm shadow-card"
    >
      <span aria-hidden className="h-2 w-2 rounded-full bg-accent" />
      <span className="mr-auto min-w-0 text-content">
        {t('myPlan.timerOn', { key: timer.issueKey, time: durationText(minutes) })}
      </span>
      <Button
        size="sm"
        variant="primary"
        disabled={log.isPending}
        onClick={() => log.mutate(timerMinutes(timer.startedAt, Date.now()))}
      >
        {t('myPlan.timerStop')}
      </Button>
      <Button size="sm" variant="ghost" disabled={log.isPending} onClick={() => onDone(null)}>
        {t('myPlan.timerDiscard')}
      </Button>
      {log.isError ? (
        <p role="alert" className="w-full text-xs text-danger-soft">
          {t('myPlan.timerFailed')}
        </p>
      ) : null}
    </div>
  );
}
