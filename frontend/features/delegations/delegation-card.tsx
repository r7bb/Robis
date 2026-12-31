'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { decisionHref } from '../decisions/decision-model.ts';
import { reviewDay } from '../documents/review-model.ts';
import { DelegationForm } from './delegation-form.tsx';
import { holderWords } from './delegation-model.ts';
import { type Delegation, useEndDelegation } from './use-delegations.ts';

const LINK =
  'rounded text-content underline decoration-line underline-offset-2 hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** One fact about a delegation: its label above, its words below. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-content">{children}</dd>
    </div>
  );
}

/** Its days in words: from and to, from with no end set, or from and the day it was ended. */
function Days({ delegation }: { delegation: Delegation }) {
  const { t } = useT();
  const from = reviewDay(delegation.startsOn);
  if (delegation.endedOn) {
    return <>{t('delegations.days.ended', { from, on: reviewDay(delegation.endedOn) })}</>;
  }
  if (delegation.endsOn) {
    return <>{t('delegations.days.until', { from, to: reviewDay(delegation.endsOn) })}</>;
  }
  return <>{t('delegations.days.open', { from })}</>;
}

/** On whose authority: the decision it rests on, the words given, or both. */
function Source({ workspaceId, delegation }: { workspaceId: string; delegation: Delegation }) {
  const { t } = useT();
  const { decision, sourceText } = delegation;
  if (!decision && !sourceText)
    return <span className="text-muted">{t('delegations.noSource')}</span>;
  return (
    <>
      {decision ? (
        <Link href={decisionHref(workspaceId, decision.id)} className={LINK}>
          <span className="font-mono text-xs tabular-nums text-faint">{decision.key}</span>{' '}
          {decision.title}
        </Link>
      ) : null}
      {decision && sourceText ? <br /> : null}
      {sourceText}
    </>
  );
}

/**
 * One delegation in the register: what, up to what, to whom and who holds
 * it today, whether it may be passed on, on whose authority, its days and
 * its review day. Owners and admins edit it, or end it after being asked;
 * ending keeps it, and `onEnded` moves focus once its buttons are gone.
 */
export function DelegationCard({
  workspaceId,
  delegation,
  today,
  canManage,
  onEnded,
}: {
  workspaceId: string;
  delegation: Delegation;
  today: string;
  canManage: boolean;
  onEnded: () => void;
}) {
  const { t, locale } = useT();
  const [mode, setMode] = useState<'read' | 'edit' | 'end'>('read');
  const end = useEndDelegation(workspaceId);
  const what = delegation.what;
  const anchor = `delegation-${delegation.id}`;
  if (mode === 'edit') {
    return (
      <li id={anchor} className="scroll-mt-20">
        <DelegationForm
          workspaceId={workspaceId}
          delegation={delegation}
          today={today}
          onDone={() => setMode('read')}
        />
      </li>
    );
  }
  const open = canManage && delegation.endedOn === null;
  return (
    <li
      id={anchor}
      data-delegation={delegation.id}
      className="scroll-mt-20 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <p className="break-words text-sm font-medium text-content">{what}</p>
          {delegation.limit ? (
            <p className="mt-0.5 break-words text-sm text-muted">{delegation.limit}</p>
          ) : null}
        </div>
        {delegation.reviewDue ? (
          <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-content">
            {t('delegations.reviewDue')}
          </span>
        ) : null}
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
        <Fact label={t('delegations.to')}>
          <span className={delegation.holder.state === 'held' ? '' : 'text-muted'}>
            {holderWords(delegation.holder, locale, delegation.endedOn !== null)}
          </span>
        </Fact>
        <Fact label={t('delegations.passOn')}>
          {t(delegation.mayPassOn ? 'delegations.passOn.yes' : 'delegations.passOn.no')}
        </Fact>
        <Fact label={t('delegations.source')}>
          <Source workspaceId={workspaceId} delegation={delegation} />
        </Fact>
        <Fact label={t('delegations.days')}>
          <Days delegation={delegation} />
        </Fact>
        {delegation.endedOn ? null : (
          <Fact label={t('delegations.review')}>
            <span className="tabular-nums">{reviewDay(delegation.reviewOn)}</span>
          </Fact>
        )}
      </dl>
      {open && mode === 'end' ? (
        <div className="mt-3 space-y-2 border-t border-line/60 pt-3">
          <p className="text-sm text-content">{t('delegations.endAsk', { what })}</p>
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="danger"
              disabled={end.isPending}
              aria-label={t('delegations.endYesNamed', { what })}
              onClick={() => end.mutate(delegation.id, { onSuccess: onEnded })}
            >
              {t('delegations.endYes')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode('read')}>
              {t('delegations.keep')}
            </Button>
          </div>
        </div>
      ) : null}
      {open && mode === 'read' ? (
        <div className="mt-3 flex flex-wrap gap-1 border-t border-line/60 pt-2">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('delegations.editNamed', { what })}
            onClick={() => setMode('edit')}
          >
            {t('delegations.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('delegations.endNamed', { what })}
            onClick={() => setMode('end')}
          >
            {t('delegations.end')}
          </Button>
        </div>
      ) : null}
      {end.isError ? (
        <div className="mt-2">
          <InlineError>{t('delegations.endFailed')}</InlineError>
        </div>
      ) : null}
    </li>
  );
}
