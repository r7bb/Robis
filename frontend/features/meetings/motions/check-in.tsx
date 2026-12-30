'use client';

import { CheckCircleIcon } from '@phosphor-icons/react';
import { CHECK_IN_TYPED_MAX, checkInCodeShown } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { formatTime } from '../../../lib/time.ts';
import { type Board, useCheckInStep, useOpenCheckIn } from './use-motions.ts';

/**
 * Self check-in: the chair opens it and shows the room a short code; each
 * person there types it and is marked present. Everyone sees whether it
 * is open, never the code. The code is the chair's to see once, as it is
 * made: the server keeps only a hash, so a chair who lost it gets a new one.
 */
export function CheckIn({
  workspaceId,
  meetingId,
  board,
}: {
  workspaceId: string;
  meetingId: string;
  board: Board;
}) {
  if (board.you.chair) {
    return <ChairCheckIn workspaceId={workspaceId} meetingId={meetingId} board={board} />;
  }
  if (!board.checkIn.open) return null;
  return <MemberCheckIn workspaceId={workspaceId} meetingId={meetingId} board={board} />;
}

const sameTime = (a: string | Date | null, b: string | Date | null) =>
  a !== null && b !== null && new Date(a).getTime() === new Date(b).getTime();

function ChairCheckIn({
  workspaceId,
  meetingId,
  board,
}: {
  workspaceId: string;
  meetingId: string;
  board: Board;
}) {
  const { t } = useT();
  const open = useOpenCheckIn(workspaceId, meetingId);
  const step = useCheckInStep(workspaceId, meetingId);
  const busy = open.isPending || step.isPending;
  const { checkIn } = board;
  // The code made here, shown while it is still the one in use: opened
  // again elsewhere, or closed, and it no longer is.
  const made = open.data;
  const shown =
    made && checkIn.open && sameTime(made.expiresAt, checkIn.expiresAt) ? made.code : null;
  const failed = open.error ?? step.error;

  return (
    <div className="space-y-1.5 text-xs">
      {shown ? <CodeCard code={shown} expiresAt={checkIn.expiresAt} /> : null}
      <p className="text-muted">
        {checkIn.open && checkIn.expiresAt
          ? t('motion.checkIn.openUntil', { time: formatTime(checkIn.expiresAt) })
          : t('motion.checkIn.hint')}
      </p>
      {checkIn.open && !shown ? <p className="text-faint">{t('motion.checkIn.lost')}</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {checkIn.open ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => open.mutate()}>
              {t('motion.checkIn.newCode')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => step.mutate({ kind: 'close' })}
            >
              {t('motion.checkIn.close')}
            </Button>
          </>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => open.mutate()}>
            {t('motion.checkIn.open')}
          </Button>
        )}
      </div>
      {failed ? <InlineError>{failed.message}</InlineError> : null}
    </div>
  );
}

/** The code, large enough to read from the back of a room, and read out letter by letter. */
function CodeCard({ code, expiresAt }: { code: string; expiresAt: string | Date | null }) {
  const { t } = useT();
  return (
    <div className="rounded-lg border border-line/70 bg-raised px-3 py-3 shadow-card">
      <p className="text-muted">{t('motion.checkIn.showRoom')}</p>
      <p
        aria-hidden="true"
        className="mt-1 select-all whitespace-nowrap font-mono text-4xl font-semibold tracking-[0.18em] text-content sm:text-5xl"
      >
        {checkInCodeShown(code)}
      </p>
      <p className="sr-only">{t('motion.checkIn.spelled', { letters: [...code].join(' ') })}</p>
      {expiresAt ? (
        <p className="mt-1.5 text-faint">
          {t('motion.checkIn.once', { time: formatTime(expiresAt) })}
        </p>
      ) : null}
    </div>
  );
}

/** What a refused check-in says, by the reason the server gives. */
const REFUSALS: Record<string, MessageKey> = {
  wrong_code: 'motion.checkIn.wrongCode',
  check_in_closed: 'motion.checkIn.closed',
  too_many_codes: 'motion.checkIn.tooMany',
  rate_limited: 'motion.checkIn.tooMany',
};

function MemberCheckIn({
  workspaceId,
  meetingId,
  board,
}: {
  workspaceId: string;
  meetingId: string;
  board: Board;
}) {
  const { t } = useT();
  const id = useId();
  const step = useCheckInStep(workspaceId, meetingId);
  const [code, setCode] = useState('');
  const typed = code.trim();
  const { expiresAt } = board.checkIn;

  if (board.you.present) {
    return (
      <p className="flex min-h-6 items-center gap-1.5 text-xs font-medium text-content">
        <CheckCircleIcon aria-hidden="true" weight="fill" className="size-4 text-accent-soft" />
        {t('motion.checkIn.done')}
      </p>
    );
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (!typed || step.isPending) return;
    step.mutate({ kind: 'checkIn', code: typed }, { onSuccess: () => setCode('') });
  }

  const refusal =
    step.error instanceof ApiError ? REFUSALS[step.error.code] : step.error ? undefined : null;

  return (
    <form onSubmit={send} className="space-y-1.5 text-xs">
      {expiresAt ? (
        <p className="text-muted">
          {t('motion.checkIn.openUntil', { time: formatTime(expiresAt) })}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <label htmlFor={id} className="text-muted">
          {t('motion.checkIn.codeLabel')}
        </label>
        <input
          id={id}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          maxLength={CHECK_IN_TYPED_MAX}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className="min-h-6 w-28 rounded-md border border-line bg-raised px-2 py-1 font-mono text-base tracking-widest text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-xs"
        />
        <Button size="sm" variant="primary" type="submit" disabled={!typed || step.isPending}>
          {t('motion.checkIn.submit')}
        </Button>
      </div>
      {refusal === null ? null : (
        <InlineError>{refusal ? t(refusal) : t('motion.checkIn.failed')}</InlineError>
      )}
    </form>
  );
}
