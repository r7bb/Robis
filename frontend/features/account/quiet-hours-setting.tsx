'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

const KEY = ['quiet-hours'] as const;

const FIELD =
  'rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * Quiet hours: a stretch of each day, on this browser's clock, when nothing
 * pings your phone. Notifications still arrive in your inbox, and email as
 * you have set it; only pushes are held back.
 */
export function QuietHoursSetting() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: KEY, queryFn: () => call(contracts['quietHours.get']) });
  const [from, setFrom] = useState('22:00');
  const [until, setUntil] = useState('07:00');
  const set = current.data?.quietHours ?? null;
  useEffect(() => {
    if (!set) return;
    setFrom(set.from);
    setUntil(set.until);
  }, [set]);

  const save = useMutation({
    mutationFn: () =>
      call(contracts['quietHours.set'], {
        body: { from, until, zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      }),
    onSuccess: (answer) => queryClient.setQueryData(KEY, answer),
  });
  const clear = useMutation({
    mutationFn: () => call(contracts['quietHours.clear']),
    onSuccess: (answer) => queryClient.setQueryData(KEY, answer),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  if (current.isPending) {
    return <div className="h-24 animate-pulse rounded-lg border border-line/70 bg-surface" />;
  }
  const failed = save.error ?? clear.error;
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-muted">
        {set
          ? t('quiet.on', {
              from: set.from,
              until: set.until,
              zone: set.zone.replace(/_/g, ' '),
            })
          : t('quiet.off')}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-xs text-faint">
          {t('quiet.from')}
          <input
            type="time"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={`${FIELD} mt-1 block`}
          />
        </label>
        <label className="block text-xs text-faint">
          {t('quiet.until')}
          <input
            type="time"
            value={until}
            onChange={(event) => setUntil(event.target.value)}
            className={`${FIELD} mt-1 block`}
          />
        </label>
        <button
          type="submit"
          disabled={save.isPending || from === until}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {save.isPending ? t('quiet.saving') : set ? t('quiet.save') : t('quiet.turnOn')}
        </button>
        {set ? (
          <button
            type="button"
            onClick={() => clear.mutate()}
            disabled={clear.isPending}
            className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-content disabled:opacity-50"
          >
            {t('quiet.turnOff')}
          </button>
        ) : null}
      </div>
      <p className="min-h-5 text-xs text-faint" aria-live="polite">
        {failed ? (
          <span className="text-danger-soft">
            {t('quiet.notSaved', { reason: (failed as Error).message })}
          </span>
        ) : null}
      </p>
    </form>
  );
}
