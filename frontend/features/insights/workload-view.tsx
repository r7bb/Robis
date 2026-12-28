'use client';

import { contracts, durationText } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { personHref } from '../../lib/links.ts';
import { awayDaysThisWeek } from '../../lib/time-off.ts';
import { usePeople } from '../../lib/use-people.ts';

/**
 * Workload: what each person has open here, as a bar against the busiest,
 * with what is overdue, due soon or urgent, and a word where someone is
 * carrying well above the team's typical load. For sharing work out, not
 * for ranking people.
 */
export function WorkloadSection({
  workspaceId,
  action,
  whenEmpty = null,
  className = 'mt-10',
}: {
  workspaceId: string;
  /** Beside the heading, such as Add to dashboard. */
  action?: ReactNode;
  /** Shown while nobody has anything open; nothing at all on Insights. */
  whenEmpty?: ReactNode;
  className?: string;
}) {
  const { t, plural } = useT();
  const headingId = useId();
  const today = localToday();
  const [scope, setScope] = useState<Scope>('all');
  // Days away, from what each person gave on their account, beside their load.
  const { people: members } = usePeople(workspaceId);
  const running = useQuery({
    queryKey: ['cycles-current', workspaceId, today],
    queryFn: () => call(contracts['cycles.current'], { params: { workspaceId }, query: { today } }),
  });
  const anyRunning = (running.data?.cycles.length ?? 0) > 0;
  const shown = anyRunning ? scope : 'all';
  const load = useQuery({
    queryKey: ['workload', workspaceId, today, shown],
    queryFn: () =>
      call(contracts['insights.workload'], {
        params: { workspaceId },
        query: { today, scope: shown },
      }),
  });
  if (!load.data) return null;
  const { people, medianOpen } = load.data;
  if (shown === 'all' && people.every((person) => person.open === 0)) return whenEmpty;
  const most = Math.max(...people.map((person) => person.open), 1);
  // Estimates are spoken of only where the team uses them at all.
  const estimating = people.some((person) => person.estimatedMinutes > 0);

  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('workload.title')}
        </h2>
        <div className="flex items-center gap-2">
          {anyRunning ? <ScopeSwitch scope={shown} onChange={setScope} /> : null}
          {action}
        </div>
      </div>
      <p className="mt-1 text-xs text-faint">
        {t(shown === 'cycles' ? 'workload.leadCycles' : 'workload.leadAll', {
          count: oneDecimal(medianOpen),
        })}
      </p>
      <ul className="mt-3 space-y-2">
        {people.map((person) => (
          <li
            key={person.userId}
            className="rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
          >
            <div className="flex items-baseline justify-between gap-3">
              <Link
                href={personHref(workspaceId, person.userId)}
                className="min-w-0 truncate text-sm text-content hover:underline"
              >
                {person.name}
              </Link>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {[
                  plural('workload.open', person.open),
                  person.inProgress > 0
                    ? t('workload.inProgress', { count: person.inProgress })
                    : '',
                  estimating ? estimatedText(person, t) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            <div aria-hidden="true" className="mt-1.5 h-1.5 rounded-full bg-content/[0.07]">
              <div
                className={`h-full rounded-full ${person.heavy ? 'bg-amber-400' : 'bg-accent'}`}
                style={{ width: `${(person.open / most) * 100}%` }}
              />
            </div>
            <Notes
              person={person}
              estimating={estimating}
              awayDays={awayDaysThisWeek(members.get(person.userId)?.timeOff, today)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

type Scope = 'all' | 'cycles';
const SCOPES: { value: Scope; label: MessageKey }[] = [
  { value: 'all', label: 'workload.scopeAll' },
  { value: 'cycles', label: 'workload.scopeCycles' },
];

/** Every open issue, or only what is planned in the cycles running now. */
function ScopeSwitch({ scope, onChange }: { scope: Scope; onChange: (scope: Scope) => void }) {
  const { t } = useT();
  return (
    <fieldset className="flex rounded-md border border-line p-0.5 text-[0.6875rem]">
      <legend className="sr-only">{t('workload.count')}</legend>
      {SCOPES.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={scope === value}
          onClick={() => onChange(value)}
          className={`rounded px-2 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft ${
            scope === value
              ? 'bg-surface font-medium text-content'
              : 'text-muted hover:text-content'
          }`}
        >
          {t(label)}
        </button>
      ))}
    </fieldset>
  );
}

type Say = (key: MessageKey, vars?: Readonly<Record<string, string | number>>) => string;

/** "~12h estimated, 3h logged", or nothing when none of it is estimated. */
function estimatedText(
  person: { estimatedMinutes: number; loggedMinutes: number },
  t: Say,
): string {
  if (person.estimatedMinutes === 0) return '';
  const time = durationText(person.estimatedMinutes);
  return person.loggedMinutes > 0
    ? t('workload.estimatedLogged', { time, logged: durationText(person.loggedMinutes) })
    : t('workload.estimated', { time });
}

/** A typical load to one decimal place at most: 2, or 2.5. */
function oneDecimal(n: number): number {
  return Math.round(n * 10) / 10;
}

/** What needs a look in someone's load, in words; nothing when nothing does. */
function Notes({
  person,
  estimating,
  awayDays,
}: {
  person: {
    overdue: number;
    dueSoon: number;
    urgent: number;
    heavy: boolean;
    open: number;
    unestimated: number;
  };
  /** Whether the team estimates at all: only then is a missing one worth a word. */
  estimating: boolean;
  /** Working days away in the seven from today, so a load is read against the time to do it. */
  awayDays: number;
}) {
  const { t, plural } = useT();
  const unestimated = estimating && person.open > 0 ? person.unestimated : 0;
  const said = [
    person.overdue > 0 ? plural('workload.overdue', person.overdue) : '',
    person.dueSoon > 0 ? plural('workload.dueSoon', person.dueSoon) : '',
    person.urgent > 0 ? plural('workload.urgent', person.urgent) : '',
    unestimated > 0 ? t('workload.unestimated', { count: unestimated }) : '',
    awayDays > 0 ? plural('workload.away', awayDays) : '',
  ].filter(Boolean);
  if (said.length === 0 && !person.heavy) return null;
  return (
    <p className="mt-1 text-[0.6875rem] text-faint">
      {said.join(' · ')}
      {person.heavy ? (
        <span className="text-amber-300">
          {said.length > 0 ? ' · ' : ''}
          {t('workload.heavy')}
        </span>
      ) : null}
    </p>
  );
}
