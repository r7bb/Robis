'use client';

import { MOTION_INTEREST_NOTE_MAX } from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { mayDeclareInterest } from './motion-model.ts';
import type { Board, Motion, MotionStep } from './use-motions.ts';

/**
 * Declaring an interest on a motion (a conflict of interest): a quiet
 * action that opens a small form with an optional note and says, before
 * it is confirmed, that everyone who reads the meeting will see it and
 * that the seat will not vote. Nothing is sent until it is confirmed.
 * Shown only to a viewer who may still declare on the motion. Whether it
 * is open is the card's, so a hint from the register can open it too.
 */
export function DeclareInterest({
  motion,
  board,
  busy,
  onStep,
  open,
  setOpen,
}: {
  motion: Motion;
  board: Board;
  busy: boolean;
  onStep: (step: MotionStep) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const { t } = useT();
  const id = useId();
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Opened, the note takes the focus, wherever it was opened from.
  useEffect(() => {
    if (open) noteRef.current?.focus();
  }, [open]);

  if (!mayDeclareInterest(motion, board)) return null;
  if (!open) {
    return (
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(true)}>
        {t('motion.interest.declare')}
      </Button>
    );
  }

  function close() {
    setOpen(false);
    setNote('');
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    onStep({ kind: 'declare', motionId: motion.id, note });
    close();
  }

  return (
    <form
      onSubmit={send}
      className="basis-full space-y-1.5 rounded-md border border-line/60 bg-raised/60 px-2.5 py-2"
    >
      <label htmlFor={`${id}-note`} className="block text-xs font-medium text-muted">
        {t('motion.interest.noteLabel')}
      </label>
      <textarea
        ref={noteRef}
        id={`${id}-note`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={MOTION_INTEREST_NOTE_MAX}
        rows={2}
        placeholder={t('motion.interest.notePlaceholder')}
        aria-describedby={`${id}-hint`}
        className="w-full resize-y rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <p id={`${id}-hint`} className="text-[0.6875rem] leading-relaxed text-muted">
        {t('motion.interest.hint')}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="primary" type="submit" disabled={busy}>
          {t('motion.interest.confirm')}
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={close}>
          {t('motion.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** The interests declared on a motion, each seat by name with its note, for every reader. */
export function InterestLines({ interests }: { interests: Motion['interests'] }) {
  const { t } = useT();
  if (interests.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-xs text-muted">
      {interests.map((one) => (
        <li key={one.seatId} className="break-words">
          <span className="text-content">{t('motion.interest.line', { seat: one.seatName })}</span>
          {one.note ? <span className="block whitespace-pre-wrap">{one.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}
