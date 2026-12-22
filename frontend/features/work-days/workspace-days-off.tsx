'use client';

import { contracts, WORKSPACE_DAYS_OFF_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { DaysOffField } from './days-off-field.tsx';
import { useWorkspaceDaysOff, workspaceKey } from './use-days-off.ts';

/** A day off as its chip reads, with the year, since the list runs across years. */
function dayOffLabel(day: string): string {
  return dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/**
 * An admin's list of the days nobody here works besides weekends, such as
 * public holidays. A new plan starts with them, and a due day moved along
 * with what it waits on steps over them.
 */
export function WorkspaceDaysOff({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const days = useWorkspaceDaysOff(workspaceId);
  const set = useMutation({
    mutationFn: (next: string[]) =>
      call(contracts['workspaces.setDaysOff'], {
        params: { workspaceId },
        body: { days: next },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workspaceKey(workspaceId) }),
  });

  return (
    <section
      aria-labelledby="workspace-days-off"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <h2 id="workspace-days-off" className="text-sm font-medium text-content">
        Days off
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted">
        Public holidays and other days nobody here works. Plans skip them, as do due days moved
        along with what they wait on.
      </p>
      <DaysOffField
        days={days}
        onChange={(next) => set.mutate(next)}
        max={WORKSPACE_DAYS_OFF_MAX}
        hint="Pick a day and add it; take one out with its cross."
        fullHint={`At most ${WORKSPACE_DAYS_OFF_MAX} days off. Take out past ones to add more.`}
        dayLabel={dayOffLabel}
        disabled={set.isPending}
      />
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : 'That did not change.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
