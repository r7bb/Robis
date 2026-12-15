'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { periodLabel } from './direct-model.ts';

/** The periods an owner picks from; a period set some other way is shown as well. */
const PERIODS = [30, 90, 180, 365, 730] as const;

/**
 * How long direct messages here are kept: until their authors delete them,
 * or a period after which they go, pictures and all, within the hour.
 */
export function DirectRetention({
  workspaceId,
  days,
  disabled,
}: {
  workspaceId: string;
  days: number | null;
  disabled: boolean;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: (next: number | null) =>
      call(contracts['workspaces.setDirectRetention'], {
        params: { workspaceId },
        body: { days: next },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] }),
  });
  const periods: readonly number[] =
    days !== null && !PERIODS.includes(days as (typeof PERIODS)[number])
      ? [...PERIODS, days].sort((a, b) => a - b)
      : PERIODS;

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <label htmlFor={id} className="text-sm text-content">
          Keep direct messages
        </label>
        <select
          id={id}
          value={days ?? ''}
          disabled={disabled || set.isPending}
          onChange={(event) => set.mutate(event.target.value ? Number(event.target.value) : null)}
          className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content disabled:opacity-60 sm:w-56"
        >
          <option value="">Until their authors delete them</option>
          {periods.map((period) => (
            <option key={period} value={period}>
              For {periodLabel(period)}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1.5 max-w-[60ch] text-xs text-faint">
        {days === null
          ? 'Nothing is deleted on a schedule. People can still delete their own messages.'
          : `Messages older than ${periodLabel(days)} are deleted within the hour, pictures included. Deleted messages cannot be brought back.`}
      </p>
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-2 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : 'That did not change.'}
          </p>
        ) : null}
      </div>
    </div>
  );
}
