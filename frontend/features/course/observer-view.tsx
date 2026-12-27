'use client';

import {
  contracts,
  OBSERVER_MIN_AGREED,
  OBSERVER_MIN_ANSWERED,
  OBSERVER_MIN_RATERS,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { segmentedStyle } from '../../lib/segmented.ts';
import { formatDay } from '../../lib/time.ts';
import {
  CATEGORY_COUNT,
  CATEGORY_TITLE,
  GROUPS,
  PERIODS,
  type PeriodId,
  periodDates,
  utcToday,
} from '../contribution/contribution-model.ts';
import { courseKeys, observedWords } from './course-model.ts';
import { useCourse } from './use-course.ts';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const CARD = 'rounded-xl border border-line/70 bg-raised p-4 shadow-card';

/** The parts of the page, each read only when opened, so each look is one audit event. */
const PARTS = [
  { id: 'team', label: 'observer.team' },
  { id: 'checkins', label: 'observer.checkins' },
  { id: 'decisions', label: 'observer.decisions' },
] as const;
type Part = (typeof PARTS)[number]['id'];

/**
 * The observer's page (D5): calm and plain, counts only. The team, with
 * each agreed member's record as counts; the check ins added up for the
 * team; and the decisions. Those not yet agreed are a name and nothing more.
 */
export function ObserverView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const course = useCourse(workspaceId);
  const [part, setPart] = useState<Part>('team');
  if (course.isPending) return null;
  if (!course.data?.me.observer) {
    return <p className="text-sm text-muted">{t('observer.notObserver')}</p>;
  }
  return (
    <div>
      <Segmented
        legend={t('nav.observer')}
        options={PARTS.map((option) => ({ id: option.id, label: t(option.label) }))}
        value={part}
        onChange={setPart}
      />
      <div className="mt-6">
        {part === 'team' ? <Team workspaceId={workspaceId} /> : null}
        {part === 'checkins' ? <Checkins workspaceId={workspaceId} /> : null}
        {part === 'decisions' ? <Decisions workspaceId={workspaceId} /> : null}
      </div>
    </div>
  );
}

function Segmented<Id extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { id: Id; label: string }[];
  value: Id;
  onChange: (id: Id) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div
        className="segmented grid gap-1 rounded-lg border border-line bg-surface p-1"
        style={{
          ...segmentedStyle(
            options.length,
            options.findIndex((option) => option.id === value),
            { pill: 'raised' },
          ),
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        }}
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={`min-h-9 rounded-md px-3 py-1 text-xs font-medium transition-colors ${RING} ${
              value === option.id ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Failed() {
  const { t } = useT();
  return (
    <p role="alert" className="text-sm text-danger-soft">
      {t('observer.loadFailed')}
    </p>
  );
}

/** Who agreed, to open their record, and who has not, by name alone. */
function Team({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const [chosen, setChosen] = useState<string | null>(null);
  const overview = useQuery({
    queryKey: courseKeys.observer(workspaceId, 'overview'),
    queryFn: () => call(contracts['observer.overview'], { params: { workspaceId } }),
  });
  if (overview.isError) return <Failed />;
  if (!overview.data) return null;
  const { agreed, notYet } = overview.data;
  return (
    <div className="space-y-6">
      <section aria-labelledby="observer-agreed">
        <h2 id="observer-agreed" className="text-sm font-semibold text-content">
          {t('course.policy.agreedList')}
        </h2>
        <p className="mt-1 text-xs text-muted">
          {agreed.length === 0 ? t('observer.nobody') : t('observer.agreedLead')}
        </p>
        {agreed.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {agreed.map((person) => (
              <li key={person.userId}>
                <button
                  type="button"
                  aria-pressed={chosen === person.userId}
                  onClick={() => setChosen(person.userId)}
                  className={`min-h-9 rounded-full border px-3 py-1 text-xs transition-colors ${RING} ${
                    chosen === person.userId
                      ? 'border-accent bg-accent/10 text-content'
                      : 'border-line bg-raised text-muted hover:text-content'
                  }`}
                >
                  {person.name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {chosen ? <Record workspaceId={workspaceId} userId={chosen} /> : null}
      {notYet.length > 0 ? (
        <section aria-labelledby="observer-not-yet" className={CARD}>
          <h2 id="observer-not-yet" className="text-sm font-medium text-content">
            {t('observer.notYet')}
          </h2>
          <p className="mt-1 text-xs text-muted">{t('observer.notYetLead')}</p>
          <ul className="mt-3 space-y-1">
            {notYet.map((person, at) => (
              // Names alone: two people may share one, and nothing else tells them apart here.
              // biome-ignore lint/suspicious/noArrayIndexKey: the list is read once, never reordered
              <li key={`${person.name}-${at}`} className="text-sm text-content">
                {person.name}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** One agreed member's record, as counts over a period ending today. */
function Record({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { t, plural } = useT();
  const [period, setPeriod] = useState<PeriodId>('30d');
  const { from, to } = periodDates(period, utcToday());
  const record = useQuery({
    queryKey: [...courseKeys.observer(workspaceId, 'record'), userId, from, to],
    queryFn: () =>
      call(contracts['observer.record'], {
        params: { workspaceId, userId },
        query: { from, to },
      }),
  });
  return (
    <section aria-labelledby="observer-record" className={CARD}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="observer-record" className="text-sm font-medium text-content">
          {record.data ? t('observer.recordOf', { name: record.data.user.name }) : ' '}
        </h2>
        <div className="sm:w-80">
          <Segmented
            legend={t('contribution.period')}
            options={PERIODS.map((option) => ({ id: option.id, label: t(option.label) }))}
            value={period}
            onChange={setPeriod}
          />
        </div>
      </div>
      {record.isError ? (
        <div className="mt-4">
          <Failed />
        </div>
      ) : null}
      {record.data
        ? GROUPS.map((group) => (
            <div key={group.title} className="mt-5">
              <h3 className="text-xs font-medium text-faint">{t(group.title)}</h3>
              <dl className="mt-2 divide-y divide-line/60">
                {group.categories.map((name) => {
                  const entry = record.data.categories.find((c) => c.category === name);
                  if (!entry) return null;
                  const words = observedWords(entry);
                  return (
                    <div key={name} className="flex items-baseline justify-between gap-4 py-2">
                      <dt className="text-sm text-content">{t(CATEGORY_TITLE[name])}</dt>
                      <dd className="text-right text-sm tabular-nums text-muted">
                        {words.kind === 'count'
                          ? plural(CATEGORY_COUNT[name], words.count)
                          : t('observer.under')}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))
        : null}
      {record.data ? (
        <p className="mt-4 text-xs tabular-nums text-muted">
          {t('observer.period', {
            from: formatDay(`${record.data.from}T12:00:00Z`),
            to: formatDay(`${record.data.to}T12:00:00Z`),
          })}
        </p>
      ) : null}
      <p className="mt-2 max-w-[65ch] text-xs leading-relaxed text-faint">
        {t('observer.tenRule')}
      </p>
    </section>
  );
}

/** Each round that is over, for the whole team, never one person. */
function Checkins({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const rounds = useQuery({
    queryKey: courseKeys.observer(workspaceId, 'checkins'),
    queryFn: () => call(contracts['observer.checkins'], { params: { workspaceId } }),
  });
  if (rounds.isError) return <Failed />;
  if (!rounds.data) return null;
  return (
    <section aria-labelledby="observer-checkins">
      <h2 id="observer-checkins" className="sr-only">
        {t('observer.checkins')}
      </h2>
      <p className="text-xs text-muted">{t('observer.checkinsLead')}</p>
      {rounds.data.rounds.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{t('observer.noRounds')}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rounds.data.rounds.map((round) => (
            <li key={round.opensOn} className={CARD}>
              <p className="text-sm font-medium text-content">
                {t('observer.round', { day: formatDay(`${round.opensOn}T12:00:00Z`) })}
              </p>
              {round.answered !== null && round.ratings ? (
                <>
                  <p className="mt-1 text-sm tabular-nums text-muted">
                    {t('observer.answered', { answered: round.answered, agreed: round.agreed })}
                  </p>
                  <p className="mt-1 text-sm tabular-nums text-muted">
                    {t('observer.ratings', round.ratings)}
                  </p>
                </>
              ) : (
                <p className="mt-1 max-w-[65ch] text-sm text-muted">
                  {t('observer.tooFew', {
                    agreed: OBSERVER_MIN_AGREED,
                    answered: OBSERVER_MIN_ANSWERED,
                    raters: OBSERVER_MIN_RATERS,
                  })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The decisions, newest first, without who proposed or made them. */
function Decisions({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const list = useQuery({
    queryKey: courseKeys.observer(workspaceId, 'decisions'),
    queryFn: () => call(contracts['observer.decisions'], { params: { workspaceId } }),
  });
  if (list.isError) return <Failed />;
  if (!list.data) return null;
  if (list.data.decisions.length === 0) {
    return <p className="text-sm text-muted">{t('observer.noDecisions')}</p>;
  }
  return (
    <section aria-labelledby="observer-decisions">
      <h2 id="observer-decisions" className="sr-only">
        {t('observer.decisions')}
      </h2>
      <ul className="divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
        {list.data.decisions.map((decision) => (
          <li key={decision.id} className="px-4 py-3">
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-mono text-xs text-faint">{decision.key}</span>
              <span className="font-medium text-content">{decision.title}</span>
              <span className="text-xs text-muted">{t(`decision.state.${decision.status}`)}</span>
            </p>
            {decision.statement ? (
              <p className="mt-1 line-clamp-3 max-w-[65ch] text-sm text-muted">
                {decision.statement}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-faint">
              {formatDay(decision.decidedAt ?? decision.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
