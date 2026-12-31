'use client';

import {
  castByHolders,
  MOTION_METHODS,
  MOTION_MIN_VOTES_SHOWN,
  MOTION_TOTAL_MAX,
  MOTION_VOTES,
  type MotionMethod,
  type MotionSituation,
  type MotionTotals,
  secretBallotTooFew,
} from '@robis/shared';
import { useId, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { DeclareInterest } from './declare-interest.tsx';
import { ownVoteIn } from './motion-model.ts';
import { ProxyVotes } from './proxy-votes.tsx';
import type { Board, Motion, MotionStep } from './use-motions.ts';

/**
 * What can be pressed on one motion, for where the viewer stands: second,
 * open debate, call the vote (by a method, and only with quorum: the
 * reason it cannot is written beside it), vote, record the count, close
 * or void, withdraw, declare an interest. The server checks every one
 * again.
 */
export function MotionActions({
  motion,
  board,
  situation,
  busy,
  onStep,
  onAmend,
  declaring,
}: {
  motion: Motion;
  board: Board;
  situation: MotionSituation;
  busy: boolean;
  onStep: (step: MotionStep) => void;
  onAmend: (() => void) | null;
  /** Whether the declare-an-interest form is open, and how to open or close it. */
  declaring: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const { t } = useT();
  const { viewer } = situation;
  const id = motion.id;
  const canWithdraw =
    (viewer.mover || viewer.chair) && ['moved', 'seconded', 'debating'].includes(motion.state);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {motion.state === 'moved' && viewer.voting && !viewer.mover ? (
        <Button size="sm" disabled={busy} onClick={() => onStep({ kind: 'second', motionId: id })}>
          {t('motion.second')}
        </Button>
      ) : null}
      {motion.state === 'seconded' && viewer.chair ? (
        <Button size="sm" disabled={busy} onClick={() => onStep({ kind: 'debate', motionId: id })}>
          {t('motion.openDebate')}
        </Button>
      ) : null}
      {motion.state === 'debating' &&
      onAmend &&
      viewer.voting &&
      !situation.amendment &&
      !motion.consentAgenda ? (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onAmend}>
          {t('motion.amend')}
        </Button>
      ) : null}
      {motion.state === 'voting' && viewer.voting ? (
        <OwnVote
          motion={motion}
          voted={ownVoteIn(motion, board)}
          present={board.you.present}
          declared={viewer.declared}
          busy={busy}
          onStep={onStep}
        />
      ) : null}
      <ProxyVotes motion={motion} board={board} busy={busy} onStep={onStep} />
      {canWithdraw ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => onStep({ kind: 'withdraw', motionId: id })}
        >
          {t('motion.withdraw')}
        </Button>
      ) : null}
      <DeclareInterest
        motion={motion}
        board={board}
        busy={busy}
        onStep={onStep}
        open={declaring.open}
        setOpen={declaring.setOpen}
      />
      {motion.state === 'debating' && viewer.chair ? (
        <CallVote board={board} situation={situation} busy={busy} motionId={id} onStep={onStep} />
      ) : null}
      {motion.state === 'voting' && viewer.chair ? (
        <CloseVote motion={motion} busy={busy} onStep={onStep} />
      ) : null}
    </div>
  );
}

/**
 * Where your own vote stands while the vote is open: a seat that declared
 * an interest is told it does not vote, whatever the method; otherwise,
 * where holders cast their own, the vote buttons.
 */
function OwnVote({
  declared,
  ...vote
}: {
  motion: Motion;
  voted: boolean;
  present: boolean;
  declared: boolean;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  if (declared) {
    return <span className="text-xs text-muted">{t('motion.interest.youDeclared')}</span>;
  }
  return castByHolders(vote.motion.method) ? <VoteButtons {...vote} /> : null;
}

/** Your vote; a roll call says first that every seat's vote will be read. */
function VoteButtons({
  motion,
  voted,
  present,
  busy,
  onStep,
}: {
  motion: Motion;
  /** Your own seat's vote is in (a vote you cast by proxy is another seat's). */
  voted: boolean;
  present: boolean;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  if (voted) {
    return <span className="text-xs text-muted">{t('motion.youVoted')}</span>;
  }
  if (!present) return <span className="text-xs text-muted">{t('motion.notPresent')}</span>;
  return (
    <fieldset className="flex flex-wrap items-center gap-1">
      {motion.method === 'roll_call' ? (
        <p className="basis-full text-[0.6875rem] text-muted">{t('motion.rollCallNotice')}</p>
      ) : null}
      <legend className="sr-only">{t('motion.yourVote')}</legend>
      {MOTION_VOTES.map((vote) => (
        <Button
          key={vote}
          size="sm"
          disabled={busy}
          onClick={() => onStep({ kind: 'cast', motionId: motion.id, vote })}
        >
          {t(`motion.vote.${vote}`)}
        </Button>
      ))}
    </fieldset>
  );
}

/** Call the vote by a method; without quorum, or with an amendment open, why not, in words. */
function CallVote({
  board,
  situation,
  busy,
  motionId,
  onStep,
}: {
  board: Board;
  situation: MotionSituation;
  busy: boolean;
  motionId: string;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  const reasonId = useId();
  const [method, setMethod] = useState<MotionMethod>('voice');
  const { quorum } = board;
  const reason = situation.amendmentOpen
    ? t('motion.amendmentOpen')
    : quorum.met
      ? null
      : t('motion.noQuorum', {
          present: quorum.present,
          seats: quorum.votingSeats,
          needed: quorum.needed,
        });
  return (
    <div className="flex basis-full flex-wrap items-center gap-1.5">
      <label className="sr-only" htmlFor={`${reasonId}-method`}>
        {t('motion.method')}
      </label>
      <select
        id={`${reasonId}-method`}
        value={method}
        onChange={(event) => setMethod(event.target.value as MotionMethod)}
        className="min-h-6 rounded-md border border-line bg-raised px-1.5 py-1 text-xs text-content"
      >
        {MOTION_METHODS.map((one) => (
          <option key={one} value={one}>
            {t(`motion.method.${one}`)}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="primary"
        disabled={busy || reason !== null}
        aria-describedby={reason ? reasonId : undefined}
        onClick={() => onStep({ kind: 'openVote', motionId, method })}
      >
        {t('motion.callVote')}
      </Button>
      {reason ? (
        <p id={reasonId} className="basis-full text-[0.6875rem] text-muted">
          {reason}
        </p>
      ) : null}
    </div>
  );
}

const NO_TOTALS: MotionTotals = { yes: 0, no: 0, abstain: 0 };

/** The chair's ways out of a vote under way: close it, or void it. */
function CloseVote({
  motion,
  busy,
  onStep,
}: {
  motion: Motion;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  return (
    <div className="flex basis-full flex-wrap items-center gap-1.5">
      {castByHolders(motion.method) ? (
        <CloseCounted motion={motion} busy={busy} onStep={onStep} />
      ) : (
        <RecordCount motion={motion} busy={busy} onStep={onStep} />
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => onStep({ kind: 'void', motionId: motion.id })}
      >
        {t('motion.voidVote')}
      </Button>
    </div>
  );
}

/** Close a roll call or ballot as counted; a secret ballot short of three says why not. */
function CloseCounted({
  motion,
  busy,
  onStep,
}: {
  motion: Motion;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  const reasonId = useId();
  const short = secretBallotTooFew(motion.method, motion.votedCount ?? 0);
  return (
    <>
      <Button
        size="sm"
        variant="primary"
        disabled={busy || short}
        aria-describedby={short ? reasonId : undefined}
        onClick={() => onStep({ kind: 'close', motionId: motion.id })}
      >
        {t('motion.closeVote')}
      </Button>
      {short ? (
        <p id={reasonId} className="order-last basis-full text-[0.6875rem] text-muted">
          {t('motion.tooFewBallots', { count: MOTION_MIN_VOTES_SHOWN })}
        </p>
      ) : null}
    </>
  );
}

/** A voice vote or show of hands: the chair records the count. */
function RecordCount({
  motion,
  busy,
  onStep,
}: {
  motion: Motion;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  const fieldId = useId();
  const [totals, setTotals] = useState<MotionTotals>(NO_TOTALS);
  return (
    <form
      className="flex basis-full flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onStep({ kind: 'close', motionId: motion.id, totals });
      }}
    >
      {MOTION_VOTES.map((vote) => (
        <label key={vote} htmlFor={`${fieldId}-${vote}`} className="text-[0.6875rem] text-muted">
          <span className="block">{t(`motion.count.${vote}`)}</span>
          <input
            id={`${fieldId}-${vote}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MOTION_TOTAL_MAX}
            value={totals[vote]}
            onChange={(event) =>
              setTotals({ ...totals, [vote]: Math.max(0, Number(event.target.value) || 0) })
            }
            className="mt-0.5 min-h-6 w-16 rounded-md border border-line bg-raised px-1.5 py-1 text-base tabular-nums text-content sm:text-xs"
          />
        </label>
      ))}
      <Button size="sm" variant="primary" type="submit" disabled={busy}>
        {t('motion.recordCount')}
      </Button>
    </form>
  );
}
