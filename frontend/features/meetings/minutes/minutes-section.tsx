'use client';

import { MINUTES_HASH_SHOWN as HASH_SHOWN } from '@robis/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { Button, Pill } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../../lib/time.ts';
import { type Minutes, useMinutes, useMinutesStep } from './use-minutes.ts';

const TOGGLE =
  '-ml-2 mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const LINK =
  'inline-flex min-h-6 items-center rounded text-xs text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A meeting's minutes (O5), opened from its card as its motions are: the
 * chair drafts them from the record and submits them; once a later
 * meeting approves them by motion, what approved them, the version, and
 * the check run again as they are read.
 */
export function MeetingMinutes({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={TOGGLE}>
        {t('minutes.section')}
      </button>
    );
  }
  return (
    <MinutesPanel workspaceId={workspaceId} meetingId={meetingId} onClose={() => setOpen(false)} />
  );
}

function MinutesPanel({
  workspaceId,
  meetingId,
  onClose,
}: {
  workspaceId: string;
  meetingId: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const answer = useMinutes(workspaceId, meetingId);
  const step = useMinutesStep(workspaceId, meetingId);
  const minutes = answer.data?.minutes ?? null;
  const mayDraft = answer.data?.you.mayDraft ?? false;

  return (
    <section
      aria-labelledby={headingId}
      className="mt-3 basis-full space-y-2 rounded-lg border border-line/70 bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="flex items-center gap-2 text-xs font-medium text-muted">
          {t('minutes.section')}
          {minutes ? (
            <Pill tone={minutes.state === 'approved' ? 'accent' : 'muted'}>
              {t(`minutes.state.${minutes.state}`)}
            </Pill>
          ) : null}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="min-h-6 rounded px-1.5 text-xs text-faint hover:text-content"
        >
          {t('meeting.close')}
        </button>
      </div>
      {answer.isPending ? (
        <p className="text-xs text-faint">{t('minutes.loading')}</p>
      ) : answer.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('minutes.loadFailed')}
        </p>
      ) : minutes ? (
        <Standing
          workspaceId={workspaceId}
          minutes={minutes}
          mayDraft={mayDraft}
          busy={step.isPending}
          onSubmit={() => step.mutate({ kind: 'submit', minutesId: minutes.id })}
          onWithdraw={() => step.mutate({ kind: 'withdraw', minutesId: minutes.id })}
        />
      ) : (
        <NoMinutes
          mayDraft={mayDraft}
          busy={step.isPending}
          onDraft={() => step.mutate({ kind: 'draft' })}
        />
      )}
      {step.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(step.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}

/** None yet: for the chair, the way to draft them from the record. */
function NoMinutes({
  mayDraft,
  busy,
  onDraft,
}: {
  mayDraft: boolean;
  busy: boolean;
  onDraft: () => void;
}) {
  const { t } = useT();
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-faint">{t('minutes.none')}</p>
      {mayDraft ? (
        <>
          <p className="text-[0.6875rem] leading-relaxed text-faint">{t('minutes.draftHint')}</p>
          <Button size="sm" variant="primary" disabled={busy} onClick={onDraft}>
            {t('minutes.draft')}
          </Button>
        </>
      ) : null}
    </div>
  );
}

/** Minutes as they stand: the document, the next step, and once approved, the record of it. */
function Standing({
  workspaceId,
  minutes,
  mayDraft,
  busy,
  onSubmit,
  onWithdraw,
}: {
  workspaceId: string;
  minutes: Minutes;
  mayDraft: boolean;
  busy: boolean;
  onSubmit: () => void;
  onWithdraw: () => void;
}) {
  const { t } = useT();
  return (
    <div className="space-y-2 text-xs">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/workspaces/${workspaceId}/documents/${minutes.document.id}`} className={LINK}>
          {t('minutes.open')}
        </Link>
        {minutes.draftedBy ? (
          <span className="text-faint">{t('minutes.draftedBy', { name: minutes.draftedBy })}</span>
        ) : null}
      </p>
      {minutes.state === 'draft' && mayDraft ? (
        <div className="space-y-1.5">
          <p className="text-[0.6875rem] leading-relaxed text-faint">{t('minutes.submitHint')}</p>
          <Button size="sm" variant="primary" disabled={busy} onClick={onSubmit}>
            {t('minutes.submit')}
          </Button>
        </div>
      ) : null}
      {minutes.state === 'submitted' ? (
        <Submitted minutes={minutes} mayWithdraw={mayDraft} busy={busy} onWithdraw={onWithdraw} />
      ) : null}
      {minutes.state === 'approved' ? <Approved minutes={minutes} /> : null}
    </div>
  );
}

/** Waiting for a motion: frozen as submitted, with the hash it names, and the chair's way back. */
function Submitted({
  minutes,
  mayWithdraw,
  busy,
  onWithdraw,
}: {
  minutes: Minutes;
  mayWithdraw: boolean;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const { t } = useT();
  return (
    <div className="space-y-1.5">
      <p className="text-muted">{t('minutes.waiting')}</p>
      <p className="text-faint">{t('minutes.frozen')}</p>
      {minutes.submittedHash ? (
        <p className="break-all font-mono text-[0.6875rem] text-faint">
          {t('minutes.hash', { hash: minutes.submittedHash.slice(0, HASH_SHOWN) })}
        </p>
      ) : null}
      {mayWithdraw ? (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onWithdraw}>
          {t('minutes.withdraw')}
        </Button>
      ) : null}
    </div>
  );
}

/** Check results that are no cause for alarm: all agrees, or there was no key to sign with. */
const QUIET_CHECKS = new Set(['intact', 'unsigned']);

/** What approved them, the check, and every approved version. */
function Approved({ minutes }: { minutes: Minutes }) {
  const { t } = useT();
  const meeting = minutes.approvedBy?.meetingTitle ?? t('minutes.aMeeting');
  const result = minutes.check?.result ?? 'changed';
  return (
    <div className="space-y-1.5">
      <p className="text-content">
        {t('minutes.approvedAt', { meeting, version: minutes.version })}
      </p>
      <p className="text-faint">{t('minutes.readOnly')}</p>
      <p role="status" className={QUIET_CHECKS.has(result) ? 'text-muted' : 'text-danger-soft'}>
        {t(`minutes.check.${result}`)}
      </p>
      {minutes.contentHash ? (
        <p className="break-all font-mono text-[0.6875rem] text-faint">
          {t('minutes.hash', { hash: minutes.contentHash.slice(0, HASH_SHOWN) })}
        </p>
      ) : null}
      {minutes.versions.length > 1 ? (
        <details className="group">
          <summary className="inline-flex min-h-6 cursor-pointer items-center rounded text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
            {t('minutes.versions', { count: minutes.versions.length })}
          </summary>
          <ol className="mt-1 space-y-0.5 text-[0.6875rem] tabular-nums text-faint">
            {minutes.versions.map((one) => (
              <li key={one.version}>
                {t('minutes.versionLine', {
                  version: one.version,
                  when: formatExact(one.approvedAt),
                  meeting: one.approvedBy?.meetingTitle ?? t('minutes.aMeeting'),
                })}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
