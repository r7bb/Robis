'use client';

import type { DecisionSourceKind, DecisionState } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { decisionHref, newDecisionHref, STATE_TONES, STATE_WORDS } from './decision-model.ts';
import { useLinkedDecisions } from './use-decisions.ts';

/** A link that does what a primary button does, styled as one. */
export const PRIMARY_LINK =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast shadow-card transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** A quiet link for a header or a card's row of actions. */
export const QUIET_LINK =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** A decision's state as a small badge. */
export function StateBadge({ state }: { state: DecisionState }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${STATE_TONES[state]}`}
    >
      {t(STATE_WORDS[state])}
    </span>
  );
}

/**
 * The decisions an issue, document, meeting or thread is a source of, as
 * a short section of its page, with a way to record a new one from it.
 * Says nothing at all when there are none and the reader cannot record one.
 */
export function LinkedDecisions({
  workspaceId,
  kind,
  refId,
  mayRecord,
  compact = false,
}: {
  workspaceId: string;
  kind: DecisionSourceKind;
  refId: string;
  mayRecord: boolean;
  /** On a card: no heading of its own, just the list and the link. */
  compact?: boolean;
}) {
  const { t } = useT();
  const linked = useLinkedDecisions(workspaceId, kind, refId);
  const decisions = linked.data?.decisions ?? [];
  if (decisions.length === 0 && !mayRecord) return null;
  const headingId = `decisions-${kind}-${refId}`;
  return (
    <section aria-labelledby={headingId} className={compact ? 'mt-3' : 'mt-6'}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2
          id={headingId}
          className={
            compact ? 'text-xs font-medium text-muted' : 'text-sm font-semibold text-content'
          }
        >
          {t('decision.linkedHeading')}
        </h2>
        {mayRecord ? (
          <Link href={newDecisionHref(workspaceId, { kind, refId })} className={QUIET_LINK}>
            {t('decision.recordFromHere')}
          </Link>
        ) : null}
      </div>
      {decisions.length > 0 ? (
        <ul className="space-y-1.5">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <Link
                href={decisionHref(workspaceId, decision.id)}
                className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {decision.key}
                </span>
                <span className="min-w-0 truncate">{decision.title}</span>
                <span className="ml-auto shrink-0">
                  <StateBadge state={decision.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : compact ? null : (
        <p className="text-sm text-faint">{t('decision.noneLinked')}</p>
      )}
    </section>
  );
}

/**
 * "Record as decision" on a room message or a Space thread: opens a new
 * decision with this as its first source. A link, so the chat's message
 * menu offers it beside the message's other actions.
 */
export function RecordDecisionLink({
  workspaceId,
  kind,
  refId,
  className = QUIET_LINK,
}: {
  workspaceId: string;
  kind: DecisionSourceKind;
  refId: string;
  className?: string;
}) {
  const { t } = useT();
  return (
    <Link
      href={newDecisionHref(workspaceId, { kind, refId })}
      data-menu-label={t('decision.recordAs')}
      className={className}
    >
      {t('decision.recordAs')}
    </Link>
  );
}
