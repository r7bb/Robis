'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';

/** This browser's own time zone, as the system reports it. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Sharing your local time: off until you choose it. Shared, people in your
 * workspaces see what time it is for you on your profile and in People; it
 * hints at where you are, so it is only ever yours to turn on or off.
 */
export function LocalTimeSetting() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const me = useQuery(meQuery());
  const shared = me.data?.user.localTimeZone ?? null;
  const set = useMutation({
    mutationFn: (timeZone: string | null) =>
      call(contracts['auth.setLocalTime'], { body: { timeZone } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
  const here = browserZone();

  return (
    <div className="space-y-3">
      <p className="max-w-[60ch] text-sm text-muted">
        {shared ? t('localTime.on', { zone: shared }) : t('localTime.off')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {shared !== here ? (
          <button
            type="button"
            disabled={set.isPending || !me.data}
            onClick={() => set.mutate(here)}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            {shared
              ? t('localTime.useInstead', { zone: here })
              : t('localTime.show', { zone: here })}
          </button>
        ) : null}
        {shared ? (
          <button
            type="button"
            disabled={set.isPending}
            onClick={() => set.mutate(null)}
            className="rounded-md px-2 py-1.5 text-sm text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            {t('localTime.stop')}
          </button>
        ) : null}
      </div>
      {set.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {(set.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}
