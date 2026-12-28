'use client';

import {
  can,
  contracts,
  durationText,
  parseDuration,
  type ResponseOf,
  type Role,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { estimateShare } from '../../lib/estimate.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { may } from '../../lib/permissions.ts';
import { useMyId } from '../../lib/use-people.ts';
import { SOLID_DISABLED } from '../board/board-classes.ts';

type IssueTime = ResponseOf<(typeof contracts)['time.forIssue']>;

/** One press logs this much, today. */
const QUICK = [15, 30, 60] as const;
/** A quick amount: finger-sized on a touch screen, as small as the words with a mouse. */
const QUICK_BUTTON =
  'inline-flex min-h-6 items-center rounded-full border border-line px-2 text-xs text-muted transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET =
  'rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50';

const dayName = (day: string) =>
  dateFormat({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

/** "2h 15m logged · 45m by you", or that there is none yet. */
function totalLine(data: IssueTime, estimate: number | null, locale: Locale = 'en'): string {
  if (data.totalMinutes === 0) {
    return estimate
      ? translate(locale, 'spent.noneLoggedOf', { estimate: durationText(estimate) })
      : translate(locale, 'spent.noneLogged');
  }
  const time = durationText(data.totalMinutes);
  const logged = estimate
    ? translate(locale, 'spent.loggedOf', { time, estimate: durationText(estimate) })
    : translate(locale, 'spent.logged', { time });
  const mine =
    data.mineMinutes > 0 && data.mineMinutes < data.totalMinutes
      ? translate(locale, 'spent.byYou', { time: durationText(data.mineMinutes) })
      : '';
  return `${logged}${mine}`;
}

/** A bar for how much of the estimate is logged, amber once past it. */
function EstimateBar({ estimate, logged }: { estimate: number | null; logged: number }) {
  const { t } = useT();
  const share = estimateShare(estimate, logged);
  if (share === null || estimate === null) return null;
  const over = logged > estimate;
  return (
    <div
      role="img"
      aria-label={
        over
          ? t('spent.over', { time: durationText(logged - estimate) })
          : t('spent.share', { share })
      }
      className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line"
    >
      {/* Grown by scaling, which the compositor draws, not by width, which lays out again. */}
      <div
        className={`h-full w-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500 ${over ? 'bg-amber-400' : 'bg-accent'}`}
        style={{ transform: `scaleX(${share / 100})` }}
      />
    </div>
  );
}

/**
 * Time spent on an issue: the total and your part, the latest entries with
 * who and when, and a quick way to log more (15m, 30m, 1h, or typed as
 * "1h 30m"), today unless another day is picked. Removed by whoever logged
 * it or an admin.
 */
export function TimeSpent({
  workspaceId,
  issueId,
  role,
  estimateMinutes = null,
}: {
  workspaceId: string;
  issueId: string;
  role: Role | undefined;
  /** The issue's estimate, set against what is logged. */
  estimateMinutes?: number | null;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const me = useMyId();
  const key = ['issue-time', workspaceId, issueId];
  const time = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['time.forIssue'], { params: { workspaceId, issueId } }),
  });
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(localToday());
  // On a phone the quick amounts show alone until Other… asks for the rest.
  const [other, setOther] = useState(false);
  const durationField = useRef<HTMLInputElement>(null);
  const log = useMutation({
    // The quick buttons are for today, always; a typed entry takes the day picked.
    mutationFn: ({ minutes, spentOn }: { minutes: number; spentOn: string }) =>
      call(contracts['time.log'], {
        params: { workspaceId, issueId },
        body: { minutes, spentOn, ...(note.trim() ? { note: note.trim() } : {}) },
      }),
    onSuccess: (next: IssueTime) => {
      queryClient.setQueryData(key, next);
      setTyped('');
      setNote('');
      setDay(localToday());
    },
  });
  const remove = useMutation({
    mutationFn: (entryId: string) =>
      call(contracts['time.remove'], { params: { workspaceId, entryId } }),
    // Removed or not (gone already, say), the list is read again.
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const canLog = may(role, 'editIssue');
  const typedMinutes = typed.trim() ? parseDuration(typed) : null;
  const unreadable = typed.trim() !== '' && typedMinutes === null;
  const hintId = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typedMinutes !== null && !log.isPending)
      log.mutate({ minutes: typedMinutes, spentOn: day });
  };

  const data = time.data;
  if (!data) return null;
  if (data.totalMinutes === 0 && !canLog) return null;

  return (
    <section aria-label={t('spent.heading')} className="mt-6">
      <p className="mb-1 text-xs font-semibold text-faint">{t('spent.heading')}</p>
      <p className="text-sm text-content">{totalLine(data, estimateMinutes, locale)}</p>
      <EstimateBar estimate={estimateMinutes} logged={data.totalMinutes} />

      <Entries
        entries={data.entries}
        mayRemove={(userId) => userId === me || (role !== undefined && can(role, 'project:delete'))}
        removing={remove.isPending}
        onRemove={(entryId) => remove.mutate(entryId)}
      />
      <Older hidden={data.entryCount - data.entries.length} />

      {canLog ? (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-1.5">
          {QUICK.map((minutes) => (
            <button
              key={minutes}
              type="button"
              disabled={log.isPending}
              onClick={() => log.mutate({ minutes, spentOn: localToday() })}
              className={QUICK_BUTTON}
            >
              +{durationText(minutes)}
            </button>
          ))}
          <OtherAmount
            open={other}
            onOpen={() => {
              setOther(true);
              requestAnimationFrame(() => durationField.current?.focus());
            }}
          >
            <input
              ref={durationField}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="1h 30m"
              maxLength={32}
              autoComplete="off"
              // 1h 30m is not a word: a phone leaves it as typed.
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label={t('spent.fieldLabel')}
              aria-invalid={unreadable}
              aria-describedby={unreadable ? hintId : undefined}
              className={`${FIELD} w-20`}
            />
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              // Short enough for the room a phone leaves it; its label says the rest.
              placeholder={t('spent.notePlaceholder')}
              aria-label={t('spent.noteLabel')}
              maxLength={200}
              className={`${FIELD} min-w-0 flex-1`}
            />
            <input
              type="date"
              value={day}
              max={localToday()}
              onChange={(event) => setDay(event.target.value || localToday())}
              aria-label={t('spent.day')}
              className={FIELD}
            />
            <button
              type="submit"
              disabled={typedMinutes === null || log.isPending}
              className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${SOLID_DISABLED}`}
            >
              {t('spent.log')}
            </button>
          </OtherAmount>
        </form>
      ) : null}
      {log.isError || remove.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {((log.error ?? remove.error) as Error).message}
        </p>
      ) : null}
      {/* Shown, and tied to the field, whenever what is typed cannot be read. */}
      {unreadable ? (
        <p id={hintId} className="mt-1 text-xs text-faint">
          {t('spent.hint')}
        </p>
      ) : null}
    </section>
  );
}

/**
 * An amount of your own, a note and a day. On a phone they wait behind
 * Other…, so the quick amounts (what a phone is mostly for) sit alone;
 * from a wider screen up they always show.
 */
function OtherAmount({
  open,
  onOpen,
  children,
}: {
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const { t } = useT();
  const fieldsId = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={fieldsId}
        onClick={onOpen}
        className={`${QUICK_BUTTON} sm:hidden ${open ? 'hidden' : ''}`}
      >
        {t('spent.other')}
      </button>
      <span id={fieldsId} className={open ? 'contents' : 'hidden sm:contents'}>
        {children}
      </span>
    </>
  );
}

/** The latest entries, each with who and when, and Remove where it is yours to remove. */
function Entries({
  entries,
  mayRemove,
  removing,
  onRemove,
}: {
  entries: IssueTime['entries'];
  mayRemove: (userId: string) => boolean;
  removing: boolean;
  onRemove: (entryId: string) => void;
}) {
  const { t } = useT();
  if (entries.length === 0) return null;
  return (
    <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-raised text-xs">
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
          <span className="min-w-0">
            <span className="text-content">{durationText(entry.minutes)}</span>
            <span className="text-faint">
              {' '}
              · {entry.userName} · {dayName(entry.spentOn)}
            </span>
            {entry.note ? <span className="block truncate text-muted">{entry.note}</span> : null}
          </span>
          {mayRemove(entry.userId) ? (
            <button
              type="button"
              onClick={() => onRemove(entry.id)}
              disabled={removing}
              aria-label={t('spent.remove', {
                time: durationText(entry.minutes),
                name: entry.userName,
              })}
              className={QUIET}
            >
              {t('issue.remove')}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Past the latest few: how many older entries the total also counts. */
function Older({ hidden }: { hidden: number }) {
  const { plural } = useT();
  if (hidden <= 0) return null;
  return <p className="mt-1 text-xs text-faint">{plural('spent.older', hidden)}</p>;
}
