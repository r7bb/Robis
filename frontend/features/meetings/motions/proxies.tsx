'use client';

import { useId, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { proxyLineKey, seatsToAppointFor } from './motion-model.ts';
import { type ProxyAsk, ProxyDialog } from './proxy-dialog.tsx';
import type { Board, MotionStep } from './use-motions.ts';

type ProxySeat = Board['proxies']['seats'][number];

/**
 * Proxies at the meeting, on its Motions area: every reader sees which
 * seats vote by proxy and through whom; a holder of a voting seat appoints
 * one while proxies are open, and sees theirs with Change and Revoke until
 * the seat has voted here; a proxy sees whose vote they cast. Instructions
 * show only where the server gave them (the holder, the proxy, owners and
 * admins). Says that a seat voting by proxy never counts toward quorum.
 */
export function Proxies({
  board,
  busy,
  error,
  onStep,
  onClearError,
}: {
  board: Board;
  busy: boolean;
  /** Why the last step failed, shown in the dialog while it is open. */
  error: string | null;
  onStep: (step: MotionStep, done?: () => void) => void;
  onClearError: () => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const [ask, setAsk] = useState<ProxyAsk | null>(null);
  const { proxies } = board;
  const toAppoint = seatsToAppointFor(board);
  if (proxies.seats.length === 0 && toAppoint.length === 0) return null;

  function save(chosen: { proxyUserId: string; instructions: string }) {
    if (!ask) return;
    const kind = ask.change ? 'changeProxy' : 'appointProxy';
    onStep({ kind, seatId: ask.seat.id, ...chosen }, () => setAsk(null));
  }

  function open(next: ProxyAsk) {
    onClearError();
    setAsk(next);
  }

  function change(one: ProxySeat) {
    open({
      seat: { id: one.seatId, name: one.seatName },
      change: true,
      proxyUserId: one.proxy.userId,
      instructions: one.instructions ?? '',
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-2 rounded-md border border-line/60 p-2.5"
    >
      <h4 id={headingId} className="text-xs font-medium text-muted">
        {t('motion.proxy.title')}
      </h4>
      {proxies.seats.length > 0 ? (
        <ul className="space-y-2 text-xs text-muted">
          {proxies.seats.map((one) => (
            <ProxyLine
              key={one.seatId}
              one={one}
              board={board}
              busy={busy}
              onChange={() => change(one)}
              onRevoke={() => onStep({ kind: 'revokeProxy', seatId: one.seatId })}
            />
          ))}
        </ul>
      ) : null}
      {toAppoint.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {toAppoint.map((seat) => (
            <Button
              key={seat.id}
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label={t('motion.proxy.appointFor', { seat: seat.name })}
              onClick={() => open({ seat, change: false, proxyUserId: '', instructions: '' })}
            >
              {t('motion.proxy.appoint')}
            </Button>
          ))}
        </div>
      ) : null}
      <p className="text-[0.6875rem] leading-relaxed text-faint">
        {proxies.allowed ? t('motion.proxy.quorumNote') : t('motion.proxy.off')}
      </p>
      <ProxyDialog
        ask={ask}
        choices={proxies.choices}
        busy={busy}
        error={ask ? error : null}
        onCancel={() => setAsk(null)}
        onSave={save}
      />
    </section>
  );
}

/** One seat with a proxy, as the reader sees it, with what they may do about it. */
function ProxyLine({
  one,
  board,
  busy,
  onChange,
  onRevoke,
}: {
  one: ProxySeat;
  board: Board;
  busy: boolean;
  onChange: () => void;
  onRevoke: () => void;
}) {
  const { t } = useT();
  const youVote = board.proxies.voteFor.some((seat) => seat.seatId === one.seatId);
  const words = one.yours
    ? t('motion.proxy.yours', { seat: one.seatName, name: one.proxy.name })
    : youVote
      ? t(one.inUse ? 'motion.proxy.youVoteFor' : 'motion.proxy.youVoteForHolderHere', {
          seat: one.seatName,
        })
      : t(proxyLineKey(one), { seat: one.seatName, name: one.proxy.name });
  return (
    <li className="break-words">
      <span className={one.yours || youVote ? 'text-content' : undefined}>{words}</span>
      {one.instructions ? (
        <span className="block whitespace-pre-wrap">
          {t('motion.proxy.instructionsFrom', { text: one.instructions })}
        </span>
      ) : null}
      {one.yours ? (
        one.locked ? (
          <span className="block text-faint">{t('motion.proxy.locked')}</span>
        ) : (
          <span className="mt-1 flex flex-wrap gap-1.5">
            {board.proxies.open ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                aria-label={t('motion.proxy.changeFor', { seat: one.seatName })}
                onClick={onChange}
              >
                {t('motion.proxy.change')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label={t('motion.proxy.revokeFor', { seat: one.seatName })}
              onClick={onRevoke}
            >
              {t('motion.proxy.revoke')}
            </Button>
          </span>
        )
      ) : null}
    </li>
  );
}
