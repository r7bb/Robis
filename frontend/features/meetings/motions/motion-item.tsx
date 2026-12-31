'use client';

import { countedByChair } from '@robis/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Pill } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { decisionHref } from '../../decisions/decision-model.ts';
import { MinutesMotionLine } from '../minutes/minutes-motion-line.tsx';
import { InterestLines } from './declare-interest.tsx';
import { InterestHintLine } from './interest-hint.tsx';
import { MotionActions } from './motion-actions.tsx';
import { MotionHelper } from './motion-helper.tsx';
import { STATE_LABEL, seatLine, situationOf } from './motion-model.ts';
import type { Board, Motion, MotionStep } from './use-motions.ts';

/** A vote under way, or a motion carried, stands out; everything else is quiet. */
const LOUD = new Set(['voting', 'adopted']);

/**
 * One motion: its state, who moved and seconded it, its words (and its
 * first words, once amended), the result as far as it may be shown, a
 * roll call's votes, the interests declared on it, a reminder from the
 * viewer's own register of interests, what can be pressed, and the helper.
 */
export function MotionItem({
  workspaceId,
  motion,
  board,
  busy,
  onStep,
  onAmend,
}: {
  workspaceId: string;
  motion: Motion;
  board: Board;
  busy: boolean;
  onStep: (step: MotionStep) => void;
  onAmend: (() => void) | null;
}) {
  const { t } = useT();
  const situation = situationOf(motion, board);
  const someone = t('motion.aSeat');
  const [declaring, setDeclaring] = useState(false);
  return (
    <article className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted">
        <Pill tone={LOUD.has(motion.state) ? 'accent' : 'muted'}>
          {t(STATE_LABEL[motion.state])}
        </Pill>
        {motion.method ? <Pill tone="muted">{t(`motion.method.${motion.method}`)}</Pill> : null}
        <span>
          {t('motion.movedBy', { seat: seatLine(motion.movedBy, someone) })}
          {motion.secondedBy
            ? ` · ${t('motion.secondedBy', { seat: seatLine(motion.secondedBy, someone) })}`
            : ''}
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-content">
        {motion.text}
      </p>
      {motion.minutes ? (
        <MinutesMotionLine workspaceId={workspaceId} minutes={motion.minutes} />
      ) : null}
      {motion.text !== motion.originalText ? (
        <p className="whitespace-pre-wrap break-words text-xs text-faint">
          {t('motion.firstMoved', { text: motion.originalText })}
        </p>
      ) : null}
      <Outcome workspaceId={workspaceId} motion={motion} />
      <InterestLines interests={motion.interests} />
      <InterestHintLine
        motion={motion}
        board={board}
        declaring={declaring}
        onDeclare={() => setDeclaring(true)}
      />
      <MotionActions
        motion={motion}
        board={board}
        situation={situation}
        busy={busy}
        onStep={onStep}
        onAmend={onAmend}
        declaring={{ open: declaring, setOpen: setDeclaring }}
      />
      <MotionHelper situation={situation} />
    </article>
  );
}

/** The count so far while open, or how it ended; never a secret ballot's running totals. */
function Outcome({ workspaceId, motion }: { workspaceId: string; motion: Motion }) {
  const { t, plural } = useT();
  const { result } = motion;
  return (
    <>
      {motion.votedCount !== null ? (
        <p className="text-xs tabular-nums text-muted">
          {plural('motion.votedSoFar', motion.votedCount)}
        </p>
      ) : null}
      {result ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-content">
          <span className="font-medium">
            {t(result.adopted ? 'motion.result.adopted' : 'motion.result.failed')}
          </span>
          <span className="text-muted">
            {result.totals ? t('motion.result.totals', result.totals) : t('motion.result.tooFew')}
          </span>
          {countedByChair(motion.method) ? (
            <span className="text-muted">{t('motion.countedByChair')}</span>
          ) : null}
          {motion.decision ? (
            <Link
              href={decisionHref(workspaceId, motion.decision.id)}
              className="font-mono text-[0.6875rem] text-accent-soft hover:underline"
            >
              {motion.decision.key}
            </Link>
          ) : null}
        </p>
      ) : null}
      {motion.rollCall && motion.rollCall.length > 0 ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[0.6875rem] text-muted">
          {motion.rollCall.map((one) => (
            <li key={one.seatId}>
              {one.seatName}: {t(`motion.vote.${one.vote}`)}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
