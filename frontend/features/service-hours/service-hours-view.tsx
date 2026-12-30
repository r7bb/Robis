'use client';

import { can, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { type DayRange, defaultRange, rangeProblem } from '../attendance/attendance-model.ts';
import { RangeFields } from '../attendance/attendance-view.tsx';
import { EntriesTable, WithdrawButton } from './entries-table.tsx';
import { KeeperView } from './keeper-view.tsx';
import { LogForm } from './log-form.tsx';
import { GoalControl, OwnGoal } from './service-hours-goal.tsx';
import { hoursWords } from './service-hours-model.ts';
import { type ServiceRecord, useServiceHours, useWithdraw } from './use-service-hours.ts';

const EMPTY_BOX =
  'rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/**
 * The Service hours page (organization mode), beside Dues and Attendance:
 * each member logs their own volunteer hours and an owner or admin
 * approves them. A member reads their own entries and sums; an owner or
 * admin reads what waits, everyone's approved hours with a CSV, and what
 * was decided. Owners and admins set the service hours goal beside the
 * range, and each reader sees how they, or everyone, stand against it. A
 * guest reads nothing here. The range opens on the last 120 days, to
 * today, as the attendance record does.
 */
export function ServiceHoursView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const [range, setRange] = useState<DayRange>(() => defaultRange(localToday()));
  const [logging, setLogging] = useState(false);
  const problem = rangeProblem(range);
  const record = useServiceHours(workspaceId, range, member && problem === null);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('serviceHours.guest')}</p>;
  const keeper = record.data?.mayKeep ?? false;
  return (
    <div className="space-y-6">
      {logging ? (
        <LogForm workspaceId={workspaceId} keeper={keeper} onDone={() => setLogging(false)} />
      ) : (
        <Button variant="primary" onClick={() => setLogging(true)}>
          {t('serviceHours.new')}
        </Button>
      )}
      <div className="space-y-2">
        <RangeFields range={range} problem={problem} onChange={setRange} />
        {record.data?.mayKeep ? (
          <GoalControl
            key={record.data.goal ?? 'none'}
            workspaceId={workspaceId}
            goal={record.data.goal}
          />
        ) : null}
      </div>
      {problem ? null : <RecordBody workspaceId={workspaceId} record={record} range={range} />}
    </div>
  );
}

/** The record for the range: an error, a placeholder while it loads, or the reader's view. */
function RecordBody({
  workspaceId,
  record,
  range,
}: {
  workspaceId: string;
  record: ReturnType<typeof useServiceHours>;
  range: DayRange;
}) {
  const { t } = useT();
  const me = useQuery(meQuery());
  if (record.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('serviceHours.failed')}
      </p>
    );
  }
  if (record.isPending) {
    return (
      <div aria-hidden="true" className="h-32 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  return record.data.mayKeep ? (
    <KeeperView
      workspaceId={workspaceId}
      data={record.data}
      range={range}
      meId={me.data?.user.id ?? null}
    />
  ) : (
    <MemberView workspaceId={workspaceId} data={record.data} />
  );
}

/**
 * A member's own hours in the range: how many are approved and how many
 * wait, against the goal when one is set, then each entry, newest day first, with where it stands and
 * Withdraw on one still waiting.
 */
function MemberView({ workspaceId, data }: { workspaceId: string; data: ServiceRecord }) {
  const { t, locale } = useT();
  const withdraw = useWithdraw(workspaceId);
  const { mine } = data;
  return (
    <section aria-labelledby="service-mine" className="space-y-3">
      <h2 id="service-mine" className="text-base font-semibold text-content">
        {t('serviceHours.mineHeading')}
      </h2>
      <p className="text-sm tabular-nums text-content">
        {t('serviceHours.mineLine', {
          approved: hoursWords(mine.approvedHours, locale),
          pending: hoursWords(mine.pendingHours, locale),
        })}
      </p>
      {data.goal === null ? null : <OwnGoal approvedHours={mine.approvedHours} goal={data.goal} />}
      {withdraw.isError ? <InlineError>{t('serviceHours.withdrawFailed')}</InlineError> : null}
      {mine.entries.length === 0 ? (
        <p className={EMPTY_BOX}>{t('serviceHours.mineEmpty')}</p>
      ) : (
        <EntriesTable
          entries={mine.entries}
          caption={t('serviceHours.mineHeading')}
          showMember={false}
          showStatus
          actions={(entry) => (
            <WithdrawButton entry={entry} busy={withdraw.isPending} onWithdraw={withdraw.mutate} />
          )}
        />
      )}
    </section>
  );
}
