'use client';

import {
  contracts,
  PAUSE_CHOICES,
  type PauseFor,
  PUSH_PAUSE_MAX_DAYS,
  pauseUntil,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { backMorning, shortDay } from '../../lib/time-off.ts';
import { untilLine } from '../status/status-line.ts';
import { TIME_OFF_KEY } from './time-off-setting.tsx';

/** The pause's cache key, shared with the mark beside the bell. */
export const PUSH_PAUSE_KEY = ['push-pause'] as const;
const KEY = PUSH_PAUSE_KEY;

/** Each pause offered, in words: the hours as a status clears after them. */
const CHOICE_WORDS: Record<PauseFor, MessageKey> = {
  '1h': 'myStatus.after.1h',
  '4h': 'myStatus.after.4h',
  morning: 'push.pause.morning',
};

const CHOICE =
  'rounded-md border border-line px-2.5 py-1 text-xs text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * Pausing pushes for now, beside the daily quiet hours: an hour, four, or
 * until morning, ending by itself. The inbox fills as ever meanwhile.
 */
export function PushPauseSetting() {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: KEY, queryFn: () => call(contracts['pushPause.get']) });
  const timeOff = useQuery({
    queryKey: TIME_OFF_KEY,
    queryFn: () => call(contracts['timeOff.get']),
  });
  // Away today: a pause that runs to the morning you are back.
  const back = backMorning(timeOff.data?.days, localToday(), new Date(), PUSH_PAUSE_MAX_DAYS);
  const pause = useMutation({
    mutationFn: (until: Date) =>
      call(contracts['pushPause.set'], { body: { until: until.toISOString() } }),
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
            {t('push.paused', { until: untilLine(until, new Date(), formatTagInUse(), locale) })}
          </p>
          <button
            type="button"
            onClick={() => resume.mutate()}
            disabled={resume.isPending}
            className={CHOICE}
          >
            {t('push.resume')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted">{t('push.pauseFor')}</p>
          {PAUSE_CHOICES.map((choice) => (
            <button
              key={choice.value}
              type="button"
              onClick={() => pause.mutate(pauseUntil(choice.value, new Date()))}
              disabled={pause.isPending}
              className={CHOICE}
            >
              {t(CHOICE_WORDS[choice.value])}
            </button>
          ))}
          {back ? (
            <button
              type="button"
              onClick={() => pause.mutate(back.at)}
              disabled={pause.isPending}
              className={CHOICE}
            >
              {t('push.untilBack', { day: shortDay(back.day, locale) })}
            </button>
          ) : null}
        </div>
      )}
      {failed ? (
        <p className="text-xs text-danger-soft">
          {t('push.notChanged', { reason: (failed as Error).message })}
        </p>
      ) : null}
    </div>
  );
}
