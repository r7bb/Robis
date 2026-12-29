'use client';

import { ClockCounterClockwiseIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { describeEvent } from '../../lib/audit-events.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../lib/time.ts';
import { STATE_WORDS } from './decision-model.ts';
import { boardWhenDecidedHref, decisionTimeline, otherHistory } from './decision-timeline.ts';
import type { DecisionDetail } from './use-decisions.ts';

/** The dot on the line for each state: the state it reached filled, the ones it passed hollow. */
const DOT =
  'absolute -left-[1.3125rem] top-1.5 size-2.5 rounded-full border-2 border-surface ring-1';

const BOARD_LINK =
  'mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content shadow-card transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A decision's timeline (Rewind, R6): proposed, decided, then superseded or
 * reversed, each with when and by whom; once decided, a link to its board
 * as it was that moment (a link with the moment in it, to paste into
 * chat), when it has a board the reader may read. Below, whatever else the
 * trail holds of it.
 */
export function DecisionHistory({
  workspaceId,
  detail,
}: {
  workspaceId: string;
  detail: DecisionDetail;
}) {
  const { t } = useT();
  const steps = decisionTimeline(detail);
  const moment = detail.boardWhenDecided;
  return (
    <>
      <section aria-labelledby="decision-timeline" className="mt-7">
        <h2 id="decision-timeline" className="mb-2 text-sm font-semibold text-content">
          {t('decision.timelineHeading')}
        </h2>
        <ol className="space-y-2.5 border-l border-line/70 pl-4">
          {steps.map((step, index) => (
            <li key={step.state} className="relative">
              <span
                aria-hidden="true"
                className={`${DOT} ${index === steps.length - 1 ? 'bg-content ring-content' : 'bg-surface ring-line'}`}
              />
              <p className="text-sm text-content">
                <span className="font-medium">{t(STATE_WORDS[step.state])}</span>
                {step.who ? (
                  <span className="text-muted">
                    {' '}
                    {t('decision.timelineBy', {
                      name: step.who.name ?? t('decision.formerMember'),
                    })}
                  </span>
                ) : null}
              </p>
              <p className="text-xs tabular-nums text-faint">
                {step.at ? (
                  <time dateTime={new Date(step.at).toISOString()}>{formatExact(step.at)}</time>
                ) : (
                  t('decision.timelineWhenUnknown')
                )}
              </p>
            </li>
          ))}
        </ol>
        {moment ? (
          <Link
            href={boardWhenDecidedHref(workspaceId, moment)}
            data-decision-board-moment=""
            className={BOARD_LINK}
          >
            <ClockCounterClockwiseIcon aria-hidden="true" size={15} />
            {t('decision.boardWhenDecided')}
          </Link>
        ) : null}
      </section>
      <OtherHistory detail={detail} />
    </>
  );
}

/** What else the trail holds of it: sources added, concerns recorded and the like. */
function OtherHistory({ detail }: { detail: DecisionDetail }) {
  const { t, locale } = useT();
  const entries = otherHistory(detail.history);
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="decision-history" className="mt-7">
      <h2 id="decision-history" className="mb-2 text-sm font-semibold text-content">
        {t('decision.historyHeading')}
      </h2>
      <ol className="space-y-1 border-l border-line/70 pl-4">
        {entries.map((entry) => (
          <li key={entry.seq} className="text-sm text-muted">
            <span className="text-content">{entry.actorName ?? t('decision.formerMember')}</span>{' '}
            {describeEvent(entry.eventType, {}, locale)}{' '}
            <span className="text-faint">
              · <time dateTime={new Date(entry.at).toISOString()}>{formatExact(entry.at)}</time>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
