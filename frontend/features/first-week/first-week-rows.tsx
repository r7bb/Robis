'use client';

import { CheckIcon } from '@phosphor-icons/react';
import type { FirstWeekStepState } from '@robis/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { openCapture } from '../capture/capture.ts';
import { DEVICE_LINKS, STEP_COPY, stepAction } from './first-week-model.ts';

/** A finger's height on a phone, a little less where there is a pointer. */
const ROW =
  'flex min-h-11 w-full min-w-0 items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-[var(--micro)] hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const SMALL_ACTION =
  'inline-flex min-h-11 items-center rounded-md px-2.5 text-xs font-medium sm:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/** The round mark beside a step: empty until done, then a tick that settles in. */
function Mark({ done }: { done: boolean }) {
  const { t } = useT();
  return (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
      {done ? (
        <span className="first-week-tick flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-contrast">
          <CheckIcon aria-hidden="true" weight="bold" className="h-3 w-3" />
        </span>
      ) : (
        <span aria-hidden="true" className="h-5 w-5 rounded-full border-2 border-line" />
      )}
      <span className="sr-only">{done ? t('firstWeek.doneMark') : t('firstWeek.notYet')}</span>
    </span>
  );
}

/** A step's words: what to do, and a line on how. */
function Words({ step }: { step: FirstWeekStepState }) {
  const { t } = useT();
  const copy = STEP_COPY[step.id];
  return (
    <span className="min-w-0 flex-1">
      <span
        className={`block text-sm font-medium text-pretty ${step.done ? 'text-muted' : 'text-content'}`}
      >
        {t(copy.label)}
      </span>
      <span className="mt-0.5 block text-xs leading-relaxed text-faint text-pretty">
        {t(copy.hint)}
      </span>
    </span>
  );
}

/** Notifications here or the app on a phone, either ticking it, or skipped. */
function DeviceRow({
  step,
  onSkip,
  skipping,
}: {
  step: FirstWeekStepState;
  onSkip: () => void;
  skipping: boolean;
}) {
  const { t } = useT();
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-lg px-2 py-2">
      <Mark done={step.done} />
      <div className="min-w-0 flex-1">
        <Words step={step} />
        {step.done ? null : (
          <div className="-ml-2.5 mt-1 flex flex-wrap items-center gap-x-1">
            <Link
              href={DEVICE_LINKS.notifications}
              className={`${SMALL_ACTION} text-accent hover:underline`}
            >
              {t('firstWeek.device.notifications')}
            </Link>
            <Link
              href={DEVICE_LINKS.install}
              className={`${SMALL_ACTION} text-accent hover:underline`}
            >
              {t('firstWeek.device.install')}
            </Link>
            <button
              type="button"
              onClick={onSkip}
              disabled={skipping}
              className={`${SMALL_ACTION} text-muted hover:text-content disabled:opacity-50`}
            >
              {t('firstWeek.device.skip')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** A step that is done somewhere: its row goes there, or opens quick capture. */
function StepRow({
  step,
  workspaceId,
  userId,
}: {
  step: FirstWeekStepState;
  workspaceId: string;
  userId: string;
}) {
  const action = stepAction(step.id, workspaceId, userId);
  const inside: ReactNode = (
    <>
      <Mark done={step.done} />
      <Words step={step} />
    </>
  );
  if (action.kind === 'capture') {
    return (
      <button type="button" onClick={() => openCapture()} className={ROW}>
        {inside}
      </button>
    );
  }
  return (
    <Link href={action.href} className={ROW}>
      {inside}
    </Link>
  );
}

/** Every step, in order, two or three across where there is room. */
export function FirstWeekRows({
  steps,
  workspaceId,
  userId,
  onSkipDevice,
  skipping,
}: {
  steps: readonly FirstWeekStepState[];
  workspaceId: string;
  userId: string;
  onSkipDevice: () => void;
  skipping: boolean;
}) {
  return (
    <ol className="mt-3 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
      {steps.map((step) => (
        <li key={step.id} className="min-w-0">
          {step.id === 'device' ? (
            <DeviceRow step={step} onSkip={onSkipDevice} skipping={skipping} />
          ) : (
            <StepRow step={step} workspaceId={workspaceId} userId={userId} />
          )}
        </li>
      ))}
    </ol>
  );
}
