'use client';

import { MOTION_TEXT_MAX } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import type { Member } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { MinutesMotions } from '../minutes/minutes-motions.tsx';
import { Attendance } from './attendance.tsx';
import { CheckIn } from './check-in.tsx';
import { MotionItem } from './motion-item.tsx';
import { motionThreads } from './motion-model.ts';
import { Proxies } from './proxies.tsx';
import { type Board, type MotionStep, useMotionStep, useMotions } from './use-motions.ts';

const TOGGLE =
  '-ml-2 mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** The card's way into check-in while it is open: the same size as the toggle, in the text colour. */
const CHECK_IN_TOGGLE =
  'mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs font-medium text-content transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A meeting's motions (O4), opened from its card as its notes are: who is
 * here and whether that makes quorum, each motion with its amendments, and
 * a field to move a new one for whoever holds a voting seat.
 */
export function MeetingMotions({
  workspaceId,
  meetingId,
  meetingStartsAt,
  members,
  mayManageQuorum,
  checkInOpen = false,
  open: shown,
  onOpenChange,
}: {
  workspaceId: string;
  meetingId: string;
  /** When it starts: motions here may approve or correct minutes of meetings before it. */
  meetingStartsAt: string;
  members: readonly Member[];
  mayManageQuorum: boolean;
  /** Whether self check-in is open now, from the meetings list: offers a way straight in. */
  checkInOpen?: boolean;
  /** Open or closed from outside (the agenda opens it once the consent agenda is moved). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useT();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = shown ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-1">
        <button type="button" onClick={() => setOpen(true)} className={TOGGLE}>
          {t('motion.section')}
        </button>
        {checkInOpen ? (
          <button type="button" onClick={() => setOpen(true)} className={CHECK_IN_TOGGLE}>
            {t('motion.checkIn.onCard')}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <MotionsPanel
      workspaceId={workspaceId}
      meetingId={meetingId}
      meetingStartsAt={meetingStartsAt}
      members={members}
      mayManageQuorum={mayManageQuorum}
      onClose={() => setOpen(false)}
    />
  );
}

function MotionsPanel({
  workspaceId,
  meetingId,
  meetingStartsAt,
  members,
  mayManageQuorum,
  onClose,
}: {
  workspaceId: string;
  meetingId: string;
  meetingStartsAt: string;
  members: readonly Member[];
  mayManageQuorum: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const motions = useMotions(workspaceId, meetingId);
  const [seatId, setSeatId] = useState<string | null>(null);
  const step = useMotionStep(workspaceId, meetingId, seatId);
  const [amending, setAmending] = useState<string | null>(null);

  function run(next: MotionStep, done?: () => void) {
    step.mutate(next, {
      onSuccess: () => {
        setAmending(null);
        done?.();
      },
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="mt-3 basis-full space-y-3 rounded-lg border border-line/70 bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-xs font-medium text-muted">
          {t('motion.section')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="min-h-6 rounded px-1.5 text-xs text-faint hover:text-content"
        >
          {t('meeting.close')}
        </button>
      </div>
      {motions.isPending ? (
        <p className="text-xs text-faint">{t('motion.loading')}</p>
      ) : motions.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('motion.loadFailed')}
        </p>
      ) : (
        <Floor
          workspaceId={workspaceId}
          meetingId={meetingId}
          meetingStartsAt={meetingStartsAt}
          board={motions.data}
          members={members}
          mayManageQuorum={mayManageQuorum}
          busy={step.isPending}
          error={step.isError ? (step.error as Error).message : null}
          onClearError={step.reset}
          seatId={seatId}
          amending={amending}
          onSeat={setSeatId}
          onAmend={setAmending}
          onStep={run}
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

function Floor({
  workspaceId,
  meetingId,
  meetingStartsAt,
  board,
  members,
  mayManageQuorum,
  busy,
  error,
  onClearError,
  seatId,
  amending,
  onSeat,
  onAmend,
  onStep,
}: {
  workspaceId: string;
  meetingId: string;
  meetingStartsAt: string;
  board: Board;
  members: readonly Member[];
  mayManageQuorum: boolean;
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  seatId: string | null;
  amending: string | null;
  onSeat: (seatId: string) => void;
  onAmend: (motionId: string | null) => void;
  onStep: (step: MotionStep, done?: () => void) => void;
}) {
  const { t } = useT();
  const threads = motionThreads(board.motions);
  const voting = board.you.seats.length > 0;
  return (
    <>
      <Attendance
        workspaceId={workspaceId}
        board={board}
        members={members}
        busy={busy}
        mayManageQuorum={mayManageQuorum}
        onStep={onStep}
      />
      <CheckIn workspaceId={workspaceId} meetingId={meetingId} board={board} />
      <Proxies
        board={board}
        busy={busy}
        error={error}
        onStep={onStep}
        onClearError={onClearError}
      />
      {board.you.seats.length > 1 ? (
        <SeatPicker board={board} seatId={seatId} onSeat={onSeat} />
      ) : null}
      {threads.length === 0 ? (
        <p className="text-xs text-faint">{t('motion.none')}</p>
      ) : (
        <ol className="space-y-3">
          {threads.map(({ motion, amendments }) => (
            <li
              key={motion.id}
              className="space-y-2 border-t border-line/60 pt-3 first:border-0 first:pt-0"
            >
              <MotionItem
                workspaceId={workspaceId}
                motion={motion}
                board={board}
                busy={busy}
                onStep={onStep}
                onAmend={() => onAmend(motion.id)}
              />
              {amendments.length > 0 || amending === motion.id ? (
                <ol
                  className="ml-1 space-y-2 border-l border-line/70 pl-3"
                  aria-label={t('motion.amendments')}
                >
                  {amendments.map((amendment) => (
                    <li key={amendment.id}>
                      <MotionItem
                        workspaceId={workspaceId}
                        motion={amendment}
                        board={board}
                        busy={busy}
                        onStep={onStep}
                        onAmend={null}
                      />
                    </li>
                  ))}
                  {amending === motion.id ? (
                    <li>
                      <MoveForm
                        label={t('motion.amendLabel')}
                        submit={t('motion.moveAmendment')}
                        initial={motion.text}
                        busy={busy}
                        onMove={(text) => onStep({ kind: 'move', text, parentMotionId: motion.id })}
                        onCancel={() => onAmend(null)}
                      />
                    </li>
                  ) : null}
                </ol>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {voting ? (
        <MinutesMotions
          workspaceId={workspaceId}
          meetingStartsAt={meetingStartsAt}
          busy={busy}
          onStep={onStep}
        />
      ) : null}
      {voting ? (
        <MoveForm
          label={t('motion.newLabel')}
          submit={t('motion.move')}
          initial=""
          busy={busy}
          onMove={(text) => onStep({ kind: 'move', text })}
        />
      ) : (
        <p className="text-[0.6875rem] text-faint">{t('motion.onlyVotingSeats')}</p>
      )}
    </>
  );
}

/** Which of your voting seats acts, when you hold more than one. */
function SeatPicker({
  board,
  seatId,
  onSeat,
}: {
  board: Board;
  seatId: string | null;
  onSeat: (seatId: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <label htmlFor={id} className="text-muted">
        {t('motion.actingAs')}
      </label>
      <select
        id={id}
        value={seatId ?? ''}
        onChange={(event) => onSeat(event.target.value)}
        className="min-h-6 rounded-md border border-line bg-raised px-1.5 py-1 text-xs text-content"
      >
        <option value="" disabled>
          {t('motion.pickSeat')}
        </option>
        {board.you.seats.map((seat) => (
          <option key={seat.id} value={seat.id}>
            {seat.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Words for a new motion, or an amendment's new wording of one. */
function MoveForm({
  label,
  submit,
  initial,
  busy,
  onMove,
  onCancel,
}: {
  label: string;
  submit: string;
  initial: string;
  busy: boolean;
  onMove: (text: string) => void;
  onCancel?: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [text, setText] = useState(initial);
  const words = text.trim();

  function send(event: FormEvent) {
    event.preventDefault();
    if (!words || busy) return;
    onMove(words);
    if (!onCancel) setText('');
  }

  return (
    <form onSubmit={send} className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {label}
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MOTION_TEXT_MAX}
        rows={2}
        placeholder={t('motion.placeholder')}
        className="w-full resize-y rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="primary" type="submit" disabled={!words || busy}>
          {submit}
        </Button>
        {onCancel ? (
          <Button size="sm" variant="ghost" type="button" onClick={onCancel}>
            {t('motion.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
