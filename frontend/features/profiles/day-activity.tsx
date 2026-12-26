'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayName } from './activity-grid-model.ts';
import { ActivityList } from './activity-list.tsx';

/**
 * What someone did on the day picked on their year: the same lines as their
 * recent activity, only that day's, on your own calendar.
 */
export function DayActivity({
  workspaceId,
  userId,
  day,
  onClose,
}: {
  workspaceId: string;
  userId: string;
  day: string;
  onClose: () => void;
}) {
  const { t, locale } = useT();
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const shown = useQuery({
    queryKey: ['activity-on', workspaceId, userId, day, tz],
    queryFn: () =>
      call(contracts['profiles.activityOn'], {
        params: { workspaceId, userId },
        query: { day, tz },
      }),
  });
  const events = shown.data?.activity ?? [];

  return (
    <section aria-labelledby="profile-day" className="mt-4 px-4" data-day-activity={day}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="profile-day" className="text-sm font-semibold text-content">
          {t('profile.dayHeading', { day: dayName(day, locale) })}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('profile.close')}
        </button>
      </div>
      {shown.isPending ? (
        <p className="mt-3 text-sm text-faint">{t('profile.loading')}</p>
      ) : shown.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger-soft">
          {t('profile.dayFailed')}
        </p>
      ) : events.length === 0 ? (
        <p className="mt-3 rounded-xl border border-line/70 bg-raised px-4 py-5 text-center text-sm text-faint shadow-card">
          {t('profile.dayEmpty')}
        </p>
      ) : (
        <ActivityList events={events} />
      )}
    </section>
  );
}
