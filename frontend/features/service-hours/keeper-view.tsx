'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { SERVICE_REASON_MAX } from '@robis/shared';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import type { DayRange } from '../attendance/attendance-model.ts';
import { FIELD } from '../reimbursements/field.tsx';
import { dayWords } from '../reimbursements/reimbursement-model.ts';
import { EntriesTable, WithdrawButton } from './entries-table.tsx';
import { BelowGoalMark, GoalSummary } from './service-hours-goal.tsx';
import {
  approvedTotal,
  type DecidedFilter,
  filterByGoal,
  filterEntries,
  type GoalFilter,
  type HoursLine,
  hoursNumber,
  hoursWords,
  serviceHoursCsv,
  serviceHoursCsvName,
} from './service-hours-model.ts';
import {
  type ServiceEntry,
  type ServiceRecord,
  useDecisions,
  useWithdraw,
} from './use-service-hours.ts';

const EMPTY_BOX =
  'rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

type Decisions = ReturnType<typeof useDecisions>;

/**
 * An owner's or admin's view: what waits for a decision (whatever its
 * day), everyone's approved hours in the range with a CSV of them and
 * how each stands against the goal, and what was decided in the range,
 * with Undo. Nobody decides on their own hours, so those rows carry no
 * buttons.
 */
export function KeeperView({
  workspaceId,
  data,
  range,
  meId,
}: {
  workspaceId: string;
  data: ServiceRecord;
  range: DayRange;
  meId: string | null;
}) {
  const { t, plural } = useT();
  const decisions = useDecisions(workspaceId);
  const withdraw = useWithdraw(workspaceId);
  const failed =
    decisions.approve.isError ||
    decisions.decline.isError ||
    decisions.undo.isError ||
    withdraw.isError;
  return (
    <div className="space-y-8">
      <section aria-labelledby="service-waiting" className="space-y-3">
        <h2 id="service-waiting" className="text-base font-semibold text-content">
          {t('serviceHours.waitingHeading')}{' '}
          <span className="ml-1 text-sm font-normal tabular-nums text-muted">
            {plural('serviceHours.entries', data.pending.length)}
          </span>
        </h2>
        {failed ? <InlineError>{t('serviceHours.decideFailed')}</InlineError> : null}
        {data.pending.length === 0 ? (
          <p className={EMPTY_BOX}>{t('serviceHours.waitingEmpty')}</p>
        ) : (
          <EntriesTable
            entries={data.pending}
            caption={t('serviceHours.waitingHeading')}
            showMember
            showStatus={false}
            actions={(entry) =>
              entry.member.id === meId ? null : (
                <PendingActions entry={entry} decisions={decisions} />
              )
            }
          />
        )}
      </section>
      <Totals data={data} range={range} />
      <Decided data={data} decisions={decisions} withdraw={withdraw} meId={meId} />
    </div>
  );
}

/** Approve, or Decline with a short reason if wanted, each named for the person and the day. */
function PendingActions({ entry, decisions }: { entry: ServiceEntry; decisions: Decisions }) {
  const { t, locale } = useT();
  const [declining, setDeclining] = useState(false);
  const busy = decisions.approve.isPending || decisions.decline.isPending;
  const named = { name: entry.member.name, day: dayWords(entry.servedOn, localToday(), locale) };
  if (declining) {
    return (
      <ReasonEditor
        name={entry.member.name}
        busy={busy}
        onDecline={(reason) =>
          decisions.decline.mutate(
            { entryId: entry.id, reason },
            { onSuccess: () => setDeclining(false) },
          )
        }
        onCancel={() => setDeclining(false)}
      />
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button
        size="sm"
        variant="secondary"
        className={ACTION}
        disabled={busy}
        aria-label={t('serviceHours.approveFor', named)}
        onClick={() => decisions.approve.mutate(entry.id)}
      >
        {t('serviceHours.approve')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={ACTION}
        disabled={busy}
        aria-label={t('serviceHours.declineFor', named)}
        onClick={() => setDeclining(true)}
      >
        {t('serviceHours.decline')}
      </Button>
    </div>
  );
}

/** A short reason for declining, which the member sees. */
function ReasonEditor({
  name,
  busy,
  onDecline,
  onCancel,
}: {
  name: string;
  busy: boolean;
  onDecline: (reason: string | null) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [text, setText] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        onDecline(text.trim() || null);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t('serviceHours.reasonLabel', { name })}
      </label>
      <input
        id={id}
        maxLength={SERVICE_REASON_MAX}
        value={text}
        placeholder={t('serviceHours.reasonPlaceholder')}
        aria-describedby={`${id}-seen`}
        onChange={(event) => setText(event.target.value)}
        className={`${FIELD} max-w-[16rem]`}
      />
      <p id={`${id}-seen`} className="basis-full text-xs text-muted">
        {t('serviceHours.reasonSeen', { name })}
      </p>
      <Button type="submit" size="sm" className={ACTION} disabled={busy}>
        {t('serviceHours.decline')}
      </Button>
      <Button size="sm" variant="ghost" className={ACTION} onClick={onCancel}>
        {t('serviceHours.cancel')}
      </Button>
    </form>
  );
}

/**
 * Everyone's approved hours in the range, most first, the sum above, and a
 * CSV of them. With a goal set: how many met it, a filter, the @names
 * below it to copy, and a mark in words on each line below it.
 */
function Totals({ data, range }: { data: ServiceRecord; range: DayRange }) {
  const { t, locale } = useT();
  const [chosen, setChosen] = useState<GoalFilter>('all');
  const { goal, people } = data;
  const filter = goal === null ? 'all' : chosen;
  const shown = filterByGoal(people, goal, filter);
  const today = localToday();
  const days = { from: dayWords(range.from, today, locale), to: dayWords(range.to, today, locale) };
  return (
    <section aria-labelledby="service-totals" className="space-y-3">
      <h2 id="service-totals" className="text-base font-semibold text-content">
        {t('serviceHours.totalsHeading')}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-content">
          {t('serviceHours.totalLine', { hours: hoursWords(approvedTotal(people), locale) })}
        </p>
        {people.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            className={ACTION}
            data-service-hours-csv
            aria-label={t('serviceHours.csv.downloadFor', days)}
            onClick={() =>
              saveFile(
                serviceHoursCsvName(range),
                serviceHoursCsv(people, locale, goal),
                'text/csv;charset=utf-8',
              )
            }
          >
            <DownloadSimpleIcon size={14} aria-hidden="true" />
            {t('serviceHours.csv.download')}
          </Button>
        ) : null}
      </div>
      {goal !== null && people.length > 0 ? (
        <GoalSummary lines={people} goal={goal} filter={filter} onFilter={setChosen} />
      ) : null}
      {people.length === 0 ? (
        <p className={EMPTY_BOX}>{t('serviceHours.rosterEmpty')}</p>
      ) : shown.length === 0 ? (
        <p className={EMPTY_BOX}>
          {t(
            filter === 'met'
              ? 'serviceHours.goal.filter.noneMet'
              : 'serviceHours.goal.filter.noneBelow',
          )}
        </p>
      ) : (
        <TotalsTable lines={shown} goal={goal} caption={t('serviceHours.totalsCaption', days)} />
      )}
    </section>
  );
}

/** Each person's approved hours, with "Below the goal" under those below it. */
function TotalsTable({
  lines,
  goal,
  caption,
}: {
  lines: readonly HoursLine[];
  goal: number | null;
  caption: string;
}) {
  const { t, locale } = useT();
  return (
    <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
      <table className="w-full text-left text-sm sm:min-w-[28rem]">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line/60 text-xs text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              {t('serviceHours.col.name')}
            </th>
            <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
              {t('serviceHours.col.username')}
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {t('serviceHours.col.approved')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/50">
          {lines.map((line) => (
            <tr key={line.id} className="align-top">
              <th scope="row" className="px-4 py-2.5 font-medium text-content">
                {line.name}
                <span className="block text-xs font-normal text-faint sm:hidden">
                  @{line.username}
                </span>
              </th>
              <td className="hidden px-4 py-2.5 text-muted sm:table-cell">@{line.username}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-content">
                {hoursNumber(line.approvedHours, locale)}
                <BelowGoalMark hours={line.approvedHours} goal={goal} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FILTERS: readonly { value: DecidedFilter; label: 'all' | 'approved' | 'declined' }[] = [
  { value: 'all', label: 'all' },
  { value: 'approved', label: 'approved' },
  { value: 'declined', label: 'declined' },
];

/**
 * What was decided in the range, newest day first, with a filter: Undo on
 * anyone else's, and Withdraw on hours the keeper logged themselves.
 */
function Decided({
  data,
  decisions,
  withdraw,
  meId,
}: {
  data: ServiceRecord;
  decisions: Decisions;
  withdraw: ReturnType<typeof useWithdraw>;
  meId: string | null;
}) {
  const { t, locale } = useT();
  const [filter, setFilter] = useState<DecidedFilter>('all');
  const shown = filterEntries(data.decided, filter);
  const busy = decisions.undo.isPending;
  return (
    <section aria-labelledby="service-decided" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="service-decided" className="text-base font-semibold text-content">
          {t('serviceHours.decidedHeading')}
        </h2>
        {data.decided.length > 0 ? (
          <fieldset className="flex min-w-0 flex-wrap gap-1.5">
            <legend className="sr-only">{t('serviceHours.filter.label')}</legend>
            {FILTERS.map((choice) => (
              <Button
                key={choice.value}
                size="sm"
                className={ACTION}
                variant={choice.value === filter ? 'secondary' : 'ghost'}
                aria-pressed={choice.value === filter}
                onClick={() => setFilter(choice.value)}
              >
                {t(`serviceHours.filter.${choice.label}`)}
              </Button>
            ))}
          </fieldset>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className={EMPTY_BOX}>
          {t(data.decided.length === 0 ? 'serviceHours.decidedEmpty' : 'serviceHours.filter.none')}
        </p>
      ) : (
        <EntriesTable
          entries={shown}
          caption={t('serviceHours.decidedHeading')}
          showMember
          showStatus
          actions={(entry) =>
            entry.member.id === meId ? (
              <WithdrawButton
                entry={entry}
                busy={withdraw.isPending}
                onWithdraw={withdraw.mutate}
              />
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className={ACTION}
                disabled={busy}
                aria-label={t('serviceHours.undoFor', {
                  name: entry.member.name,
                  day: dayWords(entry.servedOn, localToday(), locale),
                })}
                onClick={() => decisions.undo.mutate(entry.id)}
              >
                {t('serviceHours.undo')}
              </Button>
            )
          }
        />
      )}
    </section>
  );
}
