'use client';

import { can, contracts, durationText, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { segmentedStyle } from '../../lib/segmented.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useTimeZone } from '../../lib/use-time-zone.ts';
import { PublishProof } from '../proof/publish-proof.tsx';
import { CategoryCard } from './contribution-card.tsx';
import { CheckRecord, DownloadRecord } from './contribution-file.tsx';
import {
  CATEGORY_TITLE,
  categoryAnchor,
  GROUPS,
  PERIODS,
  type PeriodId,
  periodDates,
  type RecordCategory,
  stripFigure,
  todayIn,
} from './contribution-model.ts';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A contribution record (C3): your own always, a teammate's for those who
 * may read the team's, over a period ending today. Each category stands on
 * its own, with the events behind it; nothing adds them up or ranks anyone.
 */
export function ContributionView({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const { t } = useT();
  const me = useMyId();
  const [chosen, setChosen] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodId>('30d');
  // Days on the reader's own clock, as the rest of Robis counts them.
  const timeZone = useTimeZone();
  const { from, to } = periodDates(period, todayIn(timeZone));
  const subject = chosen ?? me;
  const team = can(role, 'contribution:read_team');
  const record = useQuery({
    queryKey: ['contribution', workspaceId, subject, from, to, timeZone],
    enabled: subject !== null,
    queryFn: () =>
      call(contracts['contribution.get'], {
        params: { workspaceId },
        query: { user: subject ?? undefined, from, to, timeZone },
      }),
  });

  if (!can(role, 'contribution:read_own')) {
    return <p className="text-sm text-muted">{t('contribution.notAllowed')}</p>;
  }
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {team && me ? (
          <PersonPicker workspaceId={workspaceId} me={me} value={subject} onChange={setChosen} />
        ) : (
          <span />
        )}
        <PeriodSwitch value={period} onChange={setPeriod} />
      </div>
      {record.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('contribution.loadFailed')}
        </p>
      ) : null}
      {record.data ? (
        <>
          <CountStrip categories={record.data.categories} />
          <p className="mt-3 max-w-[65ch] text-pretty text-xs leading-relaxed text-faint">
            {t('contribution.tenRule', { zone: record.data.timeZone })}
          </p>
          {GROUPS.map((group) => (
            <section key={group.title} className="mt-8">
              <h2 className="text-sm font-semibold text-content">{t(group.title)}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {group.categories.map((name) => {
                  const entry = record.data.categories.find((c) => c.category === name);
                  return entry ? (
                    <CategoryCard key={name} workspaceId={workspaceId} entry={entry} />
                  ) : null;
                })}
              </div>
            </section>
          ))}
          <div className="mt-10 flex flex-wrap items-start gap-4 border-t border-line/60 pt-5">
            <DownloadRecord
              asked={{ workspaceId, user: subject ?? undefined, from, to, timeZone }}
              name={record.data.user.name}
            />
            <CheckRecord workspaceId={workspaceId} />
          </div>
          <p className="mt-3 max-w-[65ch] text-pretty text-xs leading-relaxed text-faint">
            {t('contribution.fileNote')}
          </p>
          {/* Your own record alone: a page is published by the person it is about. */}
          {subject === me ? (
            <PublishProof
              workspaceId={workspaceId}
              period={{ from, to, timeZone }}
              categories={record.data.categories}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * Every category's count on a line of its own, in the cards' order and
 * their two groups, each a link down to its card: the figures first, the
 * explanation after.
 */
function CountStrip({ categories }: { categories: readonly RecordCategory[] }) {
  const { t } = useT();
  return (
    <nav
      aria-label={t('contribution.strip')}
      className="mt-4 grid divide-y divide-line/50 rounded-xl border border-line/70 bg-raised px-3 shadow-card sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0"
    >
      {GROUPS.map((group) => (
        <ul key={group.title} className="divide-y divide-line/50">
          {group.categories.map((name) => {
            const entry = categories.find((found) => found.category === name);
            return entry ? <StripLine key={name} entry={entry} /> : null;
          })}
        </ul>
      ))}
    </nav>
  );
}

function StripLine({ entry }: { entry: RecordCategory }) {
  const { t, plural } = useT();
  const figure = stripFigure(entry);
  const said = (() => {
    switch (figure.kind) {
      case 'count':
        return String(figure.count);
      case 'time':
        return durationText(figure.minutes);
      case 'events':
        return plural('contribution.strip.events', figure.count);
      case 'none':
        return t('contribution.strip.none');
    }
  })();
  const figured = figure.kind === 'count' || figure.kind === 'time';
  return (
    <li>
      <a
        href={`#${categoryAnchor(entry.category)}`}
        className={`flex min-h-10 items-center justify-between gap-3 rounded text-sm hover:text-content ${RING}`}
      >
        <span className="truncate text-muted">{t(CATEGORY_TITLE[entry.category])}</span>
        <span
          className={`shrink-0 tabular-nums ${figured ? 'font-semibold text-content' : 'text-muted'}`}
        >
          {said}
        </span>
      </a>
    </li>
  );
}

/** Whose record: yours first, then the team in name order, never in any other. */
function PersonPicker({
  workspaceId,
  me,
  value,
  onChange,
}: {
  workspaceId: string;
  me: string;
  value: string | null;
  onChange: (userId: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const { list } = usePeople(workspaceId);
  const people = useMemo(() => {
    // People in the team: not agents, and not guests, who have no record here.
    const humans = list.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
    const mine = humans.find((member) => member.userId === me);
    const others = humans
      .filter((member) => member.userId !== me)
      .sort((a, b) => a.name.localeCompare(b.name));
    return mine ? [mine, ...others] : others;
  }, [list, me]);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted">
        {t('contribution.person')}
      </label>
      <select
        id={id}
        value={value ?? me}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-md border border-line bg-raised px-2.5 py-1.5 text-sm text-content shadow-card sm:w-64 ${RING}`}
      >
        {people.map((member) => (
          <option key={member.userId} value={member.userId}>
            {member.userId === me ? t('contribution.you', { name: member.name }) : member.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Which days: a week, a month, a quarter or a year, up to today. */
function PeriodSwitch({
  value,
  onChange,
}: {
  value: PeriodId;
  onChange: (period: PeriodId) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{t('contribution.period')}</legend>
      <div
        className="segmented grid grid-cols-4 gap-1 rounded-lg border border-line bg-surface p-1"
        style={segmentedStyle(
          PERIODS.length,
          PERIODS.findIndex((period) => period.id === value),
          { pill: 'raised' },
        )}
      >
        {PERIODS.map((period) => (
          <button
            key={period.id}
            type="button"
            aria-pressed={value === period.id}
            onClick={() => onChange(period.id)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${RING} ${
              value === period.id ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {t(period.label)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
