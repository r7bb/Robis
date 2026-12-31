'use client';

import type { AgendaProgress, AgendaStep, RunningProgress } from '@robis/shared';
import { useEffect, useState } from 'react';
import { InlineError } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { useAgendaStep } from './use-agenda.ts';

/**
 * Running the agenda in the meeting: the chair's buttons, the running
 * item's clock, what each finished item took, and how far ahead or behind
 * the meeting is. The clock reads the time once every 30 seconds, and only
 * while an item runs and the tab is in view, so an idle page costs
 * nothing.
 */

/** How often the running item's minutes are read again. */
const TICK_MS = 30_000;

/**
 * The time now, read again every 30 seconds while `runningKey` (the
 * running item) is set and the page is visible; read at once when the
 * item changes or the page comes back into view. No timer runs otherwise.
 */
export function useAgendaClock(runningKey: string | null): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (runningKey === null) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const follow = () => {
      if (document.hidden) {
        stop();
        return;
      }
      setNow(new Date());
      if (timer === null) timer = setInterval(() => setNow(new Date()), TICK_MS);
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', follow);
    };
  }, [runningKey]);
  return now;
}

const BUTTON =
  'inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
const PRIMARY = `${BUTTON} bg-accent text-accent-contrast hover:bg-accent-hover`;
const QUIET = `${BUTTON} text-muted hover:bg-content/5 hover:text-content`;

/**
 * The chair's buttons: Start the agenda before it runs; Next item and
 * Finish while it runs; Start again after, which asks first, as it clears
 * every item's times.
 */
export function RunControls({
  workspaceId,
  meetingId,
  phase,
}: {
  workspaceId: string;
  meetingId: string;
  phase: AgendaProgress['phase'];
}) {
  const { t } = useT();
  const step = useAgendaStep(workspaceId, meetingId);
  const [confirming, setConfirming] = useState(false);
  const run = (action: AgendaStep) =>
    step.mutate(action, { onSuccess: () => setConfirming(false) });
  const busy = step.isPending;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {phase === 'waiting' ? (
          <button type="button" disabled={busy} onClick={() => run('start')} className={PRIMARY}>
            {t('meetingAgenda.run.start')}
          </button>
        ) : null}
        {phase === 'running' ? (
          <>
            <button type="button" disabled={busy} onClick={() => run('next')} className={PRIMARY}>
              {t('meetingAgenda.run.next')}
            </button>
            <button type="button" disabled={busy} onClick={() => run('finish')} className={QUIET}>
              {t('meetingAgenda.run.finish')}
            </button>
          </>
        ) : null}
        {phase === 'stopped' && !confirming ? (
          <button type="button" onClick={() => setConfirming(true)} className={QUIET}>
            {t('meetingAgenda.run.again')}
          </button>
        ) : null}
        {phase === 'stopped' && confirming ? (
          <>
            <span className="text-xs text-muted">{t('meetingAgenda.run.againAsk')}</span>
            <button type="button" onClick={() => setConfirming(false)} className={QUIET}>
              {t('meetingAgenda.run.keep')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => run('reset')}
              className={`${BUTTON} text-danger-soft hover:bg-danger/10`}
            >
              {t('meetingAgenda.run.clear')}
            </button>
          </>
        ) : null}
      </div>
      {step.isError ? <InlineError>{t('meetingAgenda.run.failed')}</InlineError> : null}
    </div>
  );
}

/** The running item's clock: "12 of 20 minutes", "4 minutes over", or "6 minutes so far". */
export function RunningClock({ running }: { running: RunningProgress }) {
  const { t, plural } = useT();
  const { elapsedMinutes, minutesLeft, over } = running;
  const words =
    minutesLeft === null
      ? plural('meetingAgenda.soFar', elapsedMinutes)
      : over
        ? plural('meetingAgenda.over', -minutesLeft)
        : plural('meetingAgenda.of', elapsedMinutes + minutesLeft, { elapsed: elapsedMinutes });
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="rounded-full bg-accent/15 px-1.5 py-0.5 font-medium text-accent-soft">
        {t('meetingAgenda.now')}
      </span>
      <span className={`tabular-nums ${over ? 'font-medium text-amber-300' : ''}`}>{words}</span>
    </span>
  );
}

/** What a finished item took: "Took 18 minutes", or "Took under a minute". */
export function TookNote({ minutes }: { minutes: number }) {
  const { t, plural } = useT();
  return (
    <span className="tabular-nums">
      {minutes < 1 ? t('meetingAgenda.tookUnder') : plural('meetingAgenda.took', minutes)}
    </span>
  );
}

/** How the meeting stands against its plan: "Running 6 minutes behind", "On time", "Finished on time". */
export function PaceLine({ progress }: { progress: AgendaProgress }) {
  const { t, plural } = useT();
  const behind = progress.behindMinutes;
  if (behind === null || progress.phase === 'waiting') return null;
  const running = progress.phase === 'running';
  const words =
    behind === 0
      ? t(running ? 'meetingAgenda.onTime' : 'meetingAgenda.finishedOnTime')
      : behind > 0
        ? plural(running ? 'meetingAgenda.behind' : 'meetingAgenda.finishedLate', behind)
        : plural(running ? 'meetingAgenda.ahead' : 'meetingAgenda.finishedEarly', -behind);
  return (
    <p
      className={`text-xs tabular-nums ${behind > 0 && running ? 'font-medium text-amber-300' : 'text-muted'}`}
    >
      {words}
    </p>
  );
}

/**
 * Said to screen readers when the running item changes or the agenda
 * stops, never as the minutes tick: the words only change with the item.
 */
export function RunAnnouncer({
  phase,
  title,
}: {
  phase: AgendaProgress['phase'];
  title: string | null;
}) {
  const { t } = useT();
  const words =
    phase === 'running' && title
      ? t('meetingAgenda.nowAnnounce', { title })
      : phase === 'stopped'
        ? t('meetingAgenda.stoppedAnnounce')
        : '';
  return (
    <p aria-live="polite" className="sr-only">
      {words}
    </p>
  );
}
