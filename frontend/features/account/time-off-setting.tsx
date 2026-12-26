'use client';

import { contracts, TIME_OFF_MAX } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { DaysOffField } from '../work-days/days-off-field.tsx';

/** Your own days away, shared with pausing pushes until you are back. */
export const TIME_OFF_KEY = ['time-off'] as const;
const KEY = TIME_OFF_KEY;

/** A day away as its chip reads, with the year, since the list runs across years. */
function dayAwayLabel(day: string): string {
  return dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/**
 * Your days away (holiday, leave). The members of your workspaces, not
 * guests, see them on the calendar and beside your name; past days go.
 */
export function TimeOffSetting() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: KEY, queryFn: () => call(contracts['timeOff.get']) });
  const save = useMutation({
    mutationFn: (days: string[]) => call(contracts['timeOff.set'], { body: { days } }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(KEY, answer);
      // Every workspace's member list carries them.
      await queryClient.invalidateQueries({ queryKey: ['members'] });
    },
  });

  if (current.isPending) {
    return <div className="h-24 animate-pulse rounded-lg border border-line/70 bg-surface" />;
  }
  if (current.isError) {
    return <p className="text-sm text-danger-soft">{t('timeOff.loadFailed')}</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('timeOff.lead')}</p>
      <DaysOffField
        days={current.data.days}
        onChange={(days) => save.mutateAsync(days)}
        max={TIME_OFF_MAX}
        legend={t('timeOff.legend')}
        quietLegend
        hint={t('daysOff.hint')}
        fullHint={t('timeOff.full', { count: TIME_OFF_MAX })}
        dayLabel={dayAwayLabel}
      />
      <div aria-live="polite">
        {save.error ? (
          <p className="text-sm text-danger-soft">
            {save.error instanceof ApiError ? save.error.message : t('timeOff.notSaved')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
