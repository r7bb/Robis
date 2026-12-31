'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, InlineError, Pill } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact, formatUntil } from '../../lib/time.ts';
import { YourAnswers } from './resolution-answer.tsx';
import { ANSWER_WORDS, countParts, STATE_WORDS } from './resolution-model.ts';
import { type FixedSeat, type Resolution, useWithdrawResolution } from './use-resolutions.ts';

/** "3 agree, 1 to answer of 5 seats": the count in words, with no bar to read. */
function CountLine({ resolution }: { resolution: Resolution }) {
  const { plural } = useT();
  const { counts } = resolution;
  const parts = countParts(counts).map((part) => plural(part.key, part.count));
  return (
    <p className="text-sm tabular-nums text-content">
      {`${parts.join(', ')} ${plural('resolutions.count.ofSeats', counts.seats)}`}
    </p>
  );
}

/** One seat on the roll: its name, who answered and what, or that it waits. */
function RollRow({ seat }: { seat: FixedSeat }) {
  const { t } = useT();
  const said = seat.declared
    ? t('resolutions.roll.declared')
    : seat.answer
      ? t(ANSWER_WORDS[seat.answer])
      : t('resolutions.roll.waiting');
  const who = seat.answeredByName ?? seat.holderName;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
      <span className="min-w-0 text-sm text-content">
        {seat.seatName}
        {who ? <span className="ml-1.5 text-xs text-muted">{who}</span> : null}
      </span>
      <span className={`text-xs ${seat.answer || seat.declared ? 'text-content' : 'text-faint'}`}>
        {said}
      </span>
      {seat.declared && seat.declaredNote ? (
        <span className="w-full text-pretty text-xs text-muted">{seat.declaredNote}</span>
      ) : null}
    </li>
  );
}

/** When it closes, or when it closed. */
function WhenLine({ resolution }: { resolution: Resolution }) {
  const { t } = useT();
  const at = resolution.closedAt ?? resolution.closesAt;
  const words =
    resolution.state === 'open'
      ? t('resolutions.closesIn', { when: formatUntil(resolution.closesAt) })
      : t('resolutions.closedOn', { when: formatExact(at) });
  return (
    <time dateTime={String(at)} title={formatExact(at)} className="text-xs text-muted">
      {words}
    </time>
  );
}

/** Withdraw, for its proposer or an admin, asked once more first. */
function Withdraw({ workspaceId, resolution }: { workspaceId: string; resolution: Resolution }) {
  const { t } = useT();
  const [sure, setSure] = useState(false);
  const withdraw = useWithdrawResolution(workspaceId, resolution.id);
  if (!resolution.canWithdraw) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {sure ? (
        <>
          <span className="text-xs text-muted">{t('resolutions.withdrawSure')}</span>
          <Button size="sm" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
            {t('resolutions.withdraw')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>
            {t('resolutions.form.cancel')}
          </Button>
        </>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setSure(true)}>
          {t('resolutions.withdraw')}
        </Button>
      )}
      {withdraw.isError ? <InlineError>{t('resolutions.withdrawFailed')}</InlineError> : null}
    </div>
  );
}

/** A written resolution: its words, rule, count, your answer, the roll, and how it ended. */
export function ResolutionCard({
  workspaceId,
  resolution,
}: {
  workspaceId: string;
  resolution: Resolution;
}) {
  const { t } = useT();
  const open = resolution.state === 'open';
  return (
    <li
      id={`resolution-${resolution.id}`}
      className="scroll-mt-24 space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Pill tone={open ? 'accent' : 'muted'}>{t(STATE_WORDS[resolution.state])}</Pill>
        <span className="text-xs text-muted">
          {t(
            resolution.rule === 'unanimous'
              ? 'resolutions.rule.unanimous'
              : 'resolutions.rule.majority',
          )}
        </span>
        <WhenLine resolution={resolution} />
      </div>
      <p className="whitespace-pre-wrap text-pretty break-words text-sm text-content">
        {resolution.text}
      </p>
      {resolution.note ? (
        <p className="whitespace-pre-wrap text-pretty break-words text-xs text-muted">
          {resolution.note}
        </p>
      ) : null}
      {resolution.proposedBy.name ? (
        <p className="text-xs text-faint">
          {t('resolutions.proposedBy', { name: resolution.proposedBy.name })}
        </p>
      ) : null}
      <CountLine resolution={resolution} />
      {resolution.decision ? (
        <Link
          href={`/workspaces/${workspaceId}/decisions/${resolution.decision.id}`}
          className="inline-flex min-h-6 items-center rounded text-sm font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('resolutions.decisionLink', { key: resolution.decision.key })}
        </Link>
      ) : null}
      <YourAnswers workspaceId={workspaceId} resolution={resolution} />
      <section>
        <h3 className="text-xs font-medium text-muted">{t('resolutions.roll.heading')}</h3>
        <ul className="mt-1 divide-y divide-line/50">
          {resolution.seats.map((seat) => (
            <RollRow key={seat.seatId} seat={seat} />
          ))}
        </ul>
      </section>
      <Withdraw workspaceId={workspaceId} resolution={resolution} />
    </li>
  );
}
