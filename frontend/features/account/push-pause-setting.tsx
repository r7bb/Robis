'use client';

import { contracts, PAUSE_CHOICES, type PauseFor, pauseUntil } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { untilLine } from '../status/status-line.ts';

/** The pause's cache key, shared with the mark beside the bell. */
export const PUSH_PAUSE_KEY = ['push-pause'] as const;
const KEY = PUSH_PAUSE_KEY;

const CHOICE =
  'rounded-md border border-line px-2.5 py-1 text-xs text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * Pausing pushes for now, beside the daily quiet hours: an hour, four, or
 * until morning, ending by itself. The inbox fills as ever meanwhile.
 */
export function PushPauseSetting() {
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: KEY, queryFn: () => call(contracts['pushPause.get']) });
  const pause = useMutation({
    mutationFn: (choice: PauseFor) =>
      call(contracts['pushPause.set'], {
        body: { until: pauseUntil(choice, new Date()).toISOString() },
      }),
    onSuccess: (answer) => queryClient.setQueryData(KEY, answer),
  });
  const resume = useMutation({
    mutationFn: () => call(contracts['pushPause.clear']),
    onSuccess: (answer) => queryClient.setQueryData(KEY, answer),
  });

  if (current.isPending) return <div className="h-8 animate-pulse rounded-md bg-surface" />;
  const until = current.data?.pausedUntil ?? null;
  const failed = pause.error ?? resume.error;
  return (
    <div className="space-y-2 rounded-lg border border-line/70 bg-surface px-3 py-2.5">
      {until ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-content" role="status">
            Pushes paused {untilLine(until, new Date())}
          </p>
          <button
            type="button"
            onClick={() => resume.mutate()}
            disabled={resume.isPending}
            className={CHOICE}
          >
            Resume now
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted">Pause pushes for now:</p>
          {PAUSE_CHOICES.map((choice) => (
            <button
              key={choice.value}
              type="button"
              onClick={() => pause.mutate(choice.value)}
              disabled={pause.isPending}
              className={CHOICE}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
      {failed ? (
        <p className="text-xs text-danger-soft">Not changed: {(failed as Error).message}</p>
      ) : null}
    </div>
  );
}
