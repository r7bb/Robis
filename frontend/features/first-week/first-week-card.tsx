'use client';

import { CheckIcon } from '@phosphor-icons/react';
import { type FirstWeekMark, type FirstWeekStepState, firstWeekProgress } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { DONE_MOMENT_MS, runsInstalled } from './first-week-model.ts';
import { FirstWeekRows } from './first-week-rows.tsx';
import { useFirstWeek, useMarkFirstWeek } from './use-first-week.ts';
import './first-week.css';

/** Whether a step is in the list and not yet done. */
const waiting = (steps: readonly FirstWeekStepState[], id: FirstWeekStepState['id']) =>
  steps.some((step) => step.id === id && !step.done);

/**
 * What only this page can tell: a board is open (the card sits on the
 * boards), or Robis runs installed on this device. Each sent once.
 */
function useSeenHere(steps: readonly FirstWeekStepState[], send: (mark: FirstWeekMark) => void) {
  const { projectId } = useParams<{ projectId?: string }>();
  const sent = useRef(new Set<FirstWeekMark>());
  const boardWaits = waiting(steps, 'board');
  const deviceWaits = waiting(steps, 'device');
  useEffect(() => {
    const once = (mark: FirstWeekMark) => {
      if (sent.current.has(mark)) return;
      sent.current.add(mark);
      send(mark);
    };
    if (projectId && boardWaits) once('board');
    if (deviceWaits && runsInstalled()) once('device');
  }, [projectId, boardWaits, deviceWaits, send]);
}

/**
 * Once every step is done: the "Done, nice" note for a moment, the list
 * put away for good at once, then nothing.
 */
function useDoneMoment(finished: boolean, send: (mark: FirstWeekMark) => void) {
  const [moment, setMoment] = useState<'before' | 'done' | 'after'>('before');
  useEffect(() => {
    if (!finished || moment !== 'before') return;
    setMoment('done');
    send('closed');
  }, [finished, moment, send]);
  useEffect(() => {
    if (moment !== 'done') return;
    const timer = window.setTimeout(() => setMoment('after'), DONE_MOMENT_MS);
    return () => window.clearTimeout(timer);
  }, [moment]);
  return moment;
}

function DoneNote() {
  const { t } = useT();
  return (
    <div className="px-4 pt-4 sm:px-6">
      <div
        role="status"
        className="first-week-done flex max-w-5xl items-center gap-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-contrast">
          <CheckIcon aria-hidden="true" weight="bold" className="h-4 w-4" />
        </span>
        <p className="min-w-0 text-sm text-pretty">
          <span className="font-semibold text-content">{t('firstWeek.done')}</span>{' '}
          <span className="text-muted">{t('firstWeek.done.lead')}</span>
        </p>
      </div>
    </div>
  );
}

/** How many are done, in words and as a thin bar. */
function Progress({ done, total }: { done: number; total: number }) {
  const { t } = useT();
  return (
    <div className="mt-3 flex items-center gap-3">
      <div
        aria-hidden="true"
        className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-line/60"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-[var(--quick)] ease-[var(--ease)] motion-reduce:transition-none"
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
      </div>
      <p className="shrink-0 text-xs tabular-nums text-muted">
        {t('firstWeek.progress', { done, total })}
      </p>
    </div>
  );
}

/**
 * Your first week, at the top of the boards for someone who joined this
 * workspace: six small steps (fewer for a guest), each ticking itself as
 * it happens, until all are done or the list is put away.
 */
export function FirstWeekCard({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const me = useQuery(meQuery());
  const userId = me.data?.user.id ?? null;
  const list = useFirstWeek(workspaceId, userId);
  const mark = useMarkFirstWeek(workspaceId);
  const send = mark.mutate;
  const steps = list.data?.shown ? list.data.steps : [];
  const progress = firstWeekProgress(steps);
  useSeenHere(steps, send);
  const moment = useDoneMoment(progress.finished, send);

  if (moment === 'done') return <DoneNote />;
  if (moment === 'after' || !userId || steps.length === 0) return null;
  const hiding = mark.isPending && mark.variables === 'closed';
  return (
    <section aria-labelledby="first-week-title" className="px-4 pt-4 sm:px-6">
      <div className="max-w-5xl rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="first-week-title" className="text-sm font-semibold text-content">
              {t('firstWeek.title')}
            </h2>
            <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
              {t('firstWeek.lead')}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0 sm:min-h-0"
            disabled={hiding}
            onClick={() => send('closed')}
          >
            {t('firstWeek.hide')}
          </Button>
        </div>
        <Progress done={progress.done} total={progress.total} />
        <FirstWeekRows
          steps={steps}
          workspaceId={workspaceId}
          userId={userId}
          onSkipDevice={() => send('device')}
          skipping={mark.isPending && mark.variables === 'device'}
        />
        {mark.isError ? (
          <div className="mt-2">
            <InlineError>{t('firstWeek.failed')}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}
