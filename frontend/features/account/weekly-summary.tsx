'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/**
 * The Monday summary email: off until you turn it on. Each one carries a
 * link that turns it off again without signing in. Only a confirmed address
 * gets it, so the switch says so while yours is not.
 */
export function WeeklySummarySetting() {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => call(contracts['auth.me']) });
  const on = me.data?.user.weeklySummary ?? false;
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['auth.setWeeklySummary'], { body: { enabled } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  return (
    <div className="rounded-lg border border-line/70 bg-surface px-4 py-3 text-sm">
      <label className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-content">Email me a summary on Mondays</span>
          <span className="block max-w-[60ch] text-xs text-faint">
            What you finished in the last week, what is due in the coming one or overdue, and any
            board whose triage is yours that week. Nothing to say, no email.
          </span>
        </span>
        <input
          type="checkbox"
          checked={on}
          aria-disabled={set.isPending || !me.data}
          onChange={(event) => {
            if (set.isPending || !me.data) return;
            set.mutate(event.target.checked);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
      </label>
      <p className="mt-2 min-h-5 text-xs text-faint" aria-live="polite">
        {set.isError ? (
          <span className="text-danger-soft">Not saved: {(set.error as Error).message}</span>
        ) : on && me.data && !me.data.user.emailVerified ? (
          'On, but it waits until you confirm your email address.'
        ) : on ? (
          `On: it comes to ${me.data?.user.email ?? 'your address'} on Monday mornings (UTC).`
        ) : (
          'Off.'
        )}
      </p>
    </div>
  );
}
