'use client';

import {
  CHECKIN_EVERY_WEEKS_DEFAULT,
  CHECKIN_EVERY_WEEKS_MAX,
  CHECKIN_EVERY_WEEKS_MIN,
  contracts,
  type Role,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { weekdayName } from '../automations/rule-model.ts';
import { dayWords } from './checkin-answer.tsx';
import { checkinKeys } from './checkin-model.ts';

const SELECT =
  'w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content disabled:opacity-60 sm:w-56';

/** Monday first, as a week is read here. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;
const EVERY = Array.from(
  { length: CHECKIN_EVERY_WEEKS_MAX - CHECKIN_EVERY_WEEKS_MIN + 1 },
  (_, at) => CHECKIN_EVERY_WEEKS_MIN + at,
);

/** This browser's time zone, the one a schedule is set on when turned on. */
function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

type Settings = { everyWeeks: number | null; weekday: number; timeZone: string };

/**
 * An admin's settings for team check ins: off until turned on; then how
 * many weeks apart and on which weekday rounds open, on the clock of the
 * browser that turned them on. An owner may also clear every answer.
 */
export function CheckinsPolicy({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const { t, plural, locale } = useT();
  const everyId = useId();
  const dayId = useId();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: checkinKeys.settings(workspaceId),
    queryFn: () => call(contracts['checkins.settings'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (body: Settings) =>
      call(contracts['checkins.setSettings'], { params: { workspaceId }, body }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(checkinKeys.settings(workspaceId), answer);
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['checkins', workspaceId] });
    },
  });
  const current = settings.data?.settings;
  const on = current?.everyWeeks != null;
  const zone = browserZone();
  const change = (next: Partial<Settings>) => {
    if (!current) return;
    set.mutate({
      everyWeeks: current.everyWeeks,
      weekday: current.weekday,
      timeZone: current.timeZone,
      ...next,
    });
  };

  return (
    <section
      aria-labelledby="checkins-policy"
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="checkins-policy" className="text-sm font-medium text-content">
            {t('nav.checkins')}
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            {on && current?.everyWeeks
              ? t('checkins.policy.on', {
                  every: plural('checkins.policy.every', current.everyWeeks),
                  weekday: weekdayName(current.weekday, locale),
                  zone: current.timeZone,
                })
              : t('checkins.policy.off')}
          </p>
        </div>
        <Switch
          checked={on}
          onChange={(next) =>
            change(
              next
                ? { everyWeeks: CHECKIN_EVERY_WEEKS_DEFAULT, timeZone: zone }
                : { everyWeeks: null },
            )
          }
          disabled={!current || set.isPending}
          labelledBy="checkins-policy"
        />
      </div>
      {on && current?.everyWeeks ? (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <label htmlFor={everyId} className="text-sm text-content">
              {t('checkins.policy.everyLabel')}
            </label>
            <select
              id={everyId}
              value={current.everyWeeks}
              disabled={set.isPending}
              onChange={(event) => change({ everyWeeks: Number(event.target.value) })}
              className={SELECT}
            >
              {EVERY.map((weeks) => (
                <option key={weeks} value={weeks}>
                  {plural('checkins.policy.everyOption', weeks)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <label htmlFor={dayId} className="text-sm text-content">
              {t('checkins.policy.weekdayLabel')}
            </label>
            <select
              id={dayId}
              value={current.weekday}
              disabled={set.isPending}
              onChange={(event) => change({ weekday: Number(event.target.value) })}
              className={SELECT}
            >
              {WEEKDAYS.map((day) => (
                <option key={day} value={day}>
                  {weekdayName(day, locale)}
                </option>
              ))}
            </select>
          </div>
          {current.timeZone !== zone ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted">
                {t('checkins.policy.zoneOther', { zone: current.timeZone })}
              </p>
              <Button size="sm" onClick={() => change({ timeZone: zone })}>
                {t('checkins.policy.useZone', { zone })}
              </Button>
            </div>
          ) : null}
          {current.nextOpensOn ? (
            <p className="text-xs text-muted">
              {t('checkins.policy.next', { day: dayWords(current.nextOpensOn, locale) })}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="mt-4 max-w-[60ch] text-xs leading-relaxed text-faint">
        {t('checkins.policy.kept')}
      </p>
      {role === 'OWNER' ? <ClearAnswers workspaceId={workspaceId} /> : null}
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : t('people.notChanged')}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** The owner's way to clear every answer and rating, asked twice. */
function ClearAnswers({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const clear = useMutation({
    mutationFn: () => call(contracts['checkins.clear'], { params: { workspaceId } }),
    onSuccess: async () => {
      setAsking(false);
      await queryClient.invalidateQueries({ queryKey: ['checkins', workspaceId] });
    },
  });
  return (
    <div className="mt-4 border-t border-line pt-4">
      {asking ? (
        <div className="space-y-3">
          <p className="max-w-[60ch] text-sm text-content">{t('checkins.policy.clearAsk')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" disabled={clear.isPending} onClick={() => clear.mutate()}>
              {t('checkins.policy.clearYes')}
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              {t('checkins.policy.clearNo')}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
          {t('checkins.policy.clear')}
        </Button>
      )}
      <div aria-live="polite">
        {clear.isSuccess ? (
          <p className="mt-2 text-xs text-muted">{t('checkins.policy.cleared')}</p>
        ) : null}
        {clear.error ? (
          <p className="mt-2 text-sm text-danger-soft">
            {clear.error instanceof ApiError ? clear.error.message : t('people.notChanged')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
