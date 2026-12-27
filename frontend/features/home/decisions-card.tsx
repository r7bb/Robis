'use client';

import Link from 'next/link';
import { useState } from 'react';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { decisionHref, revisitIsDue } from '../decisions/decision-model.ts';
import { useRevisitDecisions } from '../decisions/use-decisions.ts';
import { CardLoading, HOME_TIME, HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';

/** As many as fit a card at a glance; the rest on asking. */
const SHOWN = 5;

/**
 * Decisions to revisit: the decided decisions you own with a day set to
 * look at them again, across your workspaces, soonest first. A day that
 * has come is marked.
 */
export function DecisionsCard() {
  const { t, plural } = useT();
  const revisit = useRevisitDecisions();
  const [open, setOpen] = useState(false);
  const decisions = revisit.data?.decisions ?? [];
  const today = localToday();
  const due = decisions.filter((decision) => revisitIsDue(decision.revisitOn, today)).length;
  const shown = open ? decisions : decisions.slice(0, SHOWN);

  return (
    <HomeCard
      id="home-decisions"
      tint={WIDGET_TINTS.decisions}
      title={t('home.decisions')}
      aside={due > 0 ? <span className="text-xs">{plural('home.decisionsDue', due)}</span> : null}
    >
      {revisit.isPending ? (
        <CardLoading />
      ) : revisit.isError ? (
        <p className="text-sm text-faint">{t('home.decisionsFailed')}</p>
      ) : decisions.length === 0 ? (
        <p className="text-sm text-faint">{t('home.noDecisions')}</p>
      ) : (
        <>
          <ul className="-mx-3 space-y-1">
            {shown.map((decision) => {
              const isDue = revisitIsDue(decision.revisitOn, today);
              return (
                <li key={decision.id}>
                  <Link
                    href={decisionHref(decision.workspaceId, decision.id)}
                    className="block rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-content/5 focus-visible:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                        {decision.key}
                      </span>
                      <span className="min-w-0 truncate text-content">{decision.title}</span>
                      {/* A date due is marked by the word, not by a style of its own. */}
                      <span className="ml-auto shrink-0 whitespace-nowrap">
                        <span className={HOME_TIME}>
                          {decision.revisitOn ? formatDay(`${decision.revisitOn}T12:00:00`) : null}
                        </span>
                        {isDue ? (
                          <span className="text-xs font-medium text-content">
                            {t('home.commaDue')}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-faint">
                      {decision.workspaceName}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {decisions.length > SHOWN ? (
            <MoreToggle
              open={open}
              more={decisions.length - SHOWN}
              onToggle={() => setOpen((was) => !was)}
            />
          ) : null}
        </>
      )}
    </HomeCard>
  );
}
