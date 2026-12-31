'use client';

import { MOTION_VOTES } from '@robis/shared';
import { Button } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { type ProxySeat, type ProxyVoteState, proxyVoteState } from './motion-model.ts';
import type { Board, Motion, MotionStep } from './use-motions.ts';

/** What a seat held by proxy says when it does not take a vote now. */
const SAID: Record<Exclude<ProxyVoteState, 'vote'>, MessageKey> = {
  off: 'motion.proxy.off',
  declared: 'motion.proxy.declared',
  voted: 'motion.proxy.votedFor',
  holderHere: 'motion.proxy.youVoteForHolderHere',
  notPresent: 'motion.notPresent',
};

/**
 * The votes you cast by proxy on a roll call or secret ballot: for each
 * seat whose proxy you hold here, a separate control, labelled with the
 * seat, apart from your own vote. Each says why when it cannot vote.
 */
export function ProxyVotes({
  motion,
  board,
  busy,
  onStep,
}: {
  motion: Motion;
  board: Board;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const seats = board.proxies.voteFor.flatMap((seat) => {
    const state = proxyVoteState(motion, board, seat);
    return state ? [{ seat, state }] : [];
  });
  if (seats.length === 0) return null;
  return (
    <div className="basis-full space-y-1.5">
      {seats.map(({ seat, state }) => (
        <ProxyVote
          key={seat.seatId}
          motion={motion}
          seat={seat}
          state={state}
          busy={busy}
          onStep={onStep}
        />
      ))}
    </div>
  );
}

function ProxyVote({
  motion,
  seat,
  state,
  busy,
  onStep,
}: {
  motion: Motion;
  seat: ProxySeat;
  state: ProxyVoteState;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  if (state !== 'vote') {
    return <p className="text-xs text-muted">{t(SAID[state], { seat: seat.seatName })}</p>;
  }
  return (
    <fieldset className="flex flex-wrap items-center gap-1 rounded-md border border-line/60 px-2 py-1.5">
      <legend className="px-1 text-[0.6875rem] font-medium text-content">
        {t('motion.proxy.voteFor', { seat: seat.seatName })}
      </legend>
      {MOTION_VOTES.map((vote) => {
        const label = t(`motion.vote.${vote}`);
        return (
          <Button
            key={vote}
            size="sm"
            disabled={busy}
            aria-label={t('motion.proxy.voteLabel', { vote: label, seat: seat.seatName })}
            onClick={() =>
              onStep({ kind: 'proxyVote', motionId: motion.id, seatId: seat.seatId, vote })
            }
          >
            {label}
          </Button>
        );
      })}
    </fieldset>
  );
}
