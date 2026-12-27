'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { CardPlace } from '../chat/issue-hover-card.ts';
import { useIssueHoverCard } from '../chat/issue-hover-card.tsx';
import { CONFIDENCE_WORDS, decisionHref } from './decision-model.ts';
import { StateBadge } from './decision-parts.tsx';
import { decisionKeyQuery } from './use-decisions.ts';

/**
 * A decision's key (DEC-12) where it is written: looked up when pressed,
 * then its page opens. Rested on, or reached by keyboard, it shows a card
 * with the decision's title, state, owner and confidence, as an issue key
 * does.
 */
export function DecisionKeyLink({
  workspaceId,
  decisionKey,
}: {
  workspaceId: string;
  decisionKey: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useT();
  const [missing, setMissing] = useState(false);
  const card = useIssueHoverCard();

  async function open() {
    card.close();
    try {
      const { decision } = await queryClient.fetchQuery(decisionKeyQuery(workspaceId, decisionKey));
      router.push(decisionHref(workspaceId, decision.id));
    } catch {
      // Never recorded here, or not yours to read: say so where it is.
      setMissing(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        {...(missing ? {} : card.triggerProps)}
        title={missing ? t('decision.keyMissing', { key: decisionKey }) : undefined}
        aria-label={missing ? undefined : t('decision.openKey', { key: decisionKey })}
        className={`rounded px-1 font-mono text-[0.85em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
          missing ? 'text-faint line-through' : 'bg-accent/15 text-accent-soft hover:bg-accent/25'
        }`}
      >
        {decisionKey}
      </button>
      {card.place && !missing ? (
        <DecisionHoverCard
          id={card.id}
          workspaceId={workspaceId}
          decisionKey={decisionKey}
          place={card.place}
        />
      ) : null}
    </>
  );
}

/** The card under (or over) a key; it only describes it, so nothing in it can be pressed. */
function DecisionHoverCard({
  id,
  workspaceId,
  decisionKey,
  place,
}: {
  id: string;
  workspaceId: string;
  decisionKey: string;
  place: CardPlace;
}) {
  const { t } = useT();
  const found = useQuery(decisionKeyQuery(workspaceId, decisionKey));
  const decision = found.data?.decision;
  return createPortal(
    <div
      id={id}
      className="pop-in pointer-events-none fixed z-50 w-72 rounded-xl border border-line bg-raised p-3 text-xs text-content shadow-pop"
      style={place}
    >
      {decision ? (
        <>
          <p className="flex items-center gap-2">
            <span className="font-mono text-faint">{decision.key}</span>
            <StateBadge state={decision.status} />
          </p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug">{decision.title}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-faint">{t('decision.ownerLabel')}</dt>
            <dd className="truncate">{decision.ownerName ?? t('decision.noOwner')}</dd>
            <dt className="text-faint">{t('decision.confidenceLabel')}</dt>
            <dd>{t(CONFIDENCE_WORDS[decision.confidence])}</dd>
          </dl>
        </>
      ) : found.isError ? (
        <p className="text-faint">{t('decision.keyFailed')}</p>
      ) : (
        <p className="h-4 rounded bg-content/5 motion-safe:animate-pulse">
          <span className="sr-only">{t('hover.loading')}</span>
        </p>
      )}
    </div>,
    document.body,
  );
}
