'use client';

import { can, type Role } from '@robis/shared';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { countWords, ownStatusLine, periodWords } from './dues-model.ts';
import { DuesRoster } from './dues-roster.tsx';
import { PeriodForm } from './period-form.tsx';
import { type DuesList, type DuesPeriod, useArchivePeriod, useDues } from './use-dues.ts';

const EMPTY_BOX =
  'rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/**
 * The Dues page (organization mode), beside Seats: who has paid each dues
 * period. Whoever keeps the record (an owner or admin, or the paying
 * seat's holder today) adds periods and marks people on each roster;
 * every other member reads their own line. A guest reads nothing here. No
 * money moves through Robis, and the page says so.
 */
export function DuesView({ workspaceId, role }: { workspaceId: string; role: Role | undefined }) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const dues = useDues(workspaceId, member);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('dues.guest')}</p>;
  if (dues.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('dues.listFailed')}
      </p>
    );
  }
  if (dues.isPending) {
    return (
      <div aria-hidden="true" className="h-24 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  return (
    <div className="space-y-6">
      <p className="max-w-[60ch] text-pretty text-sm text-muted">{t('dues.noMoney')}</p>
      {dues.data.mayKeep ? (
        <KeeperView workspaceId={workspaceId} periods={dues.data.periods} />
      ) : (
        <MemberView list={dues.data} />
      )}
    </div>
  );
}

/** A member's own line for each period: paid on a day, waived, or who to ask. */
function MemberView({ list }: { list: DuesList }) {
  const { t, locale } = useT();
  const today = localDayOf(new Date());
  if (list.periods.length === 0) return <p className={EMPTY_BOX}>{t('dues.empty.member')}</p>;
  return (
    <section aria-labelledby="dues-yours">
      <h2 id="dues-yours" className="text-sm font-semibold text-content">
        {t('dues.yours')}
      </h2>
      <ul className="mt-2 divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
        {list.periods.map((period) => (
          <li
            key={period.id}
            className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-content">{period.name}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {periodWords(period, today, locale)}
              </span>
            </span>
            <span className="shrink-0 text-sm text-content">
              {ownStatusLine(
                period.mine
                  ? {
                      status: period.mine.status,
                      markedOn: localDayOf(new Date(period.mine.markedAt)),
                    }
                  : null,
                { today, payingSeat: list.payingSeat?.name ?? null, locale },
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The keeper's view: a new period, the periods in use and the archived
 * ones, and the roster of the one chosen (the newest in use to begin with).
 */
function KeeperView({
  workspaceId,
  periods,
}: {
  workspaceId: string;
  periods: readonly DuesPeriod[];
}) {
  const { t } = useT();
  const [adding, setAdding] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const inUse = periods.filter((period) => period.archivedAt === null);
  const archived = periods.filter((period) => period.archivedAt !== null);
  const chosen = periods.find((period) => period.id === chosenId) ?? inUse[0] ?? null;

  return (
    <div className="space-y-6">
      {adding ? (
        <PeriodForm
          workspaceId={workspaceId}
          onDone={(made) => {
            setAdding(false);
            if (made) setChosenId(made);
          }}
        />
      ) : (
        <Button variant="primary" onClick={() => setAdding(true)}>
          {t('dues.new')}
        </Button>
      )}
      {periods.length === 0 ? (
        <p className={EMPTY_BOX}>{t('dues.empty.keeper')}</p>
      ) : (
        <PeriodList
          workspaceId={workspaceId}
          label={t('dues.periods')}
          periods={inUse}
          chosenId={chosen?.id ?? null}
          onChoose={setChosenId}
        />
      )}
      {chosen ? (
        <section aria-labelledby="dues-roster" className="space-y-3">
          <h2 id="dues-roster" className="text-base font-semibold text-content">
            {chosen.name}
            {chosen.archivedAt ? (
              <span className="ml-2 text-xs font-normal text-muted">
                {t('dues.period.archived')}
              </span>
            ) : null}
          </h2>
          <DuesRoster key={chosen.id} workspaceId={workspaceId} period={chosen} />
        </section>
      ) : null}
      {archived.length > 0 ? (
        <PeriodList
          workspaceId={workspaceId}
          label={t('dues.archivedHeading')}
          periods={archived}
          chosenId={chosen?.id ?? null}
          onChoose={setChosenId}
        />
      ) : null}
    </div>
  );
}

function PeriodList({
  workspaceId,
  label,
  periods,
  chosenId,
  onChoose,
}: {
  workspaceId: string;
  label: string;
  periods: readonly DuesPeriod[];
  chosenId: string | null;
  onChoose: (id: string) => void;
}) {
  const headingId = useId();
  if (periods.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-sm font-semibold text-content">
        {label}
      </h2>
      <ul className="mt-2 divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
        {periods.map((period) => (
          <PeriodRow
            key={period.id}
            workspaceId={workspaceId}
            period={period}
            chosen={period.id === chosenId}
            onChoose={() => onChoose(period.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function PeriodRow({
  workspaceId,
  period,
  chosen,
  onChoose,
}: {
  workspaceId: string;
  period: DuesPeriod;
  chosen: boolean;
  onChoose: () => void;
}) {
  const { t, locale } = useT();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const archive = useArchivePeriod(workspaceId);
  const today = localDayOf(new Date());
  const inUse = period.archivedAt === null;

  if (editing) {
    return (
      <li className="p-3">
        <PeriodForm workspaceId={workspaceId} period={period} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`px-4 py-3 ${chosen ? 'bg-surface' : ''}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <button
          type="button"
          aria-pressed={chosen}
          onClick={onChoose}
          className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <span className="block text-sm font-medium text-content">{period.name}</span>
          <span className="mt-0.5 block text-xs text-muted">
            {periodWords(period, today, locale)}
            {period.counts ? ` · ${countWords(period.counts, locale).join(', ')}` : null}
          </span>
        </button>
        {inUse ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="min-h-6"
              aria-label={t('dues.editFor', { name: period.name })}
              onClick={() => setEditing(true)}
            >
              {t('dues.edit')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-6"
              aria-label={t('dues.archiveFor', { name: period.name })}
              onClick={() => setConfirming(true)}
            >
              {t('dues.archive')}
            </Button>
          </div>
        ) : null}
      </div>
      {confirming ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-content">
          <p>{t('dues.archiveConfirm', { name: period.name })}</p>
          <Button
            size="sm"
            className="min-h-6"
            disabled={archive.isPending}
            onClick={() => archive.mutate(period.id, { onSuccess: () => setConfirming(false) })}
          >
            {t('dues.archiveYes')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="min-h-6"
            onClick={() => setConfirming(false)}
          >
            {t('dues.archiveNo')}
          </Button>
        </div>
      ) : null}
      {archive.isError ? <InlineError>{t('dues.archiveFailed')}</InlineError> : null}
    </li>
  );
}
