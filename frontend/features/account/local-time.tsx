'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** This browser's own time zone, as the system reports it. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Sharing your local time: off until you choose it. Shared, people in your
 * workspaces see what time it is for you on your profile and in People; it
 * hints at where you are, so it is only ever yours to turn on or off.
 */
export function LocalTimeSetting() {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => call(contracts['auth.me']) });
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
        {shared
          ? `People in your workspaces see your local time, in ${shared}.`
          : 'Off: nobody sees your time zone. Turn it on so teammates know when it is day or night for you.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {shared !== here ? (
          <button
            type="button"
            disabled={set.isPending || !me.data}
            onClick={() => set.mutate(here)}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            {shared ? `Use ${here} instead` : `Show my local time (${here})`}
          </button>
        ) : null}
        {shared ? (
          <button
            type="button"
            disabled={set.isPending}
            onClick={() => set.mutate(null)}
            className="rounded-md px-2 py-1.5 text-sm text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            Stop showing it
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
