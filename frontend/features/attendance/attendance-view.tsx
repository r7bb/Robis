'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { ATTENDANCE_DAYS_MAX, can, type Role } from '@robis/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import { dayWords } from '../reimbursements/reimbursement-model.ts';
import { meetingHref } from '../welcome-brief/welcome-brief-model.ts';
import {
  ExpectationControl,
  ExpectationSummary,
  OwnExpectation,
} from './attendance-expectation.tsx';
import {
  type AttendanceLine,
  attendanceCsv,
  attendanceCsvName,
  type DayRange,
  defaultRange,
  type ExpectationFilter,
  filterByExpectation,
  ownMeetings,
  rangeProblem,
  shareWords,
  sortedLines,
  standingOf,
} from './attendance-model.ts';
import { type AttendanceRecord, useAttendance } from './use-attendance.ts';

const EMPTY_BOX =
  'rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * The Attendance page (organization mode), beside Seats and Dues: across
 * a range of days, how many of the meetings where the chair marked who was
 * present each member was at. Owners and admins read everyone, and may
 * download it as CSV; every other member reads their own count. Owners
 * and admins set the attendance expectation beside the range, and each
 * reader sees how they, or everyone, stand against it. A guest reads
 * nothing here. The range opens on the last 120 days, to today.
 */
export function AttendanceView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const [range, setRange] = useState<DayRange>(() => defaultRange(localToday()));
  const problem = rangeProblem(range);
  const record = useAttendance(workspaceId, range, member && problem === null);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('attendance.guest')}</p>;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <RangeFields range={range} problem={problem} onChange={setRange} />
        {record.data?.mayKeep ? (
          <ExpectationControl
            key={record.data.expectation ?? 'none'}
            workspaceId={workspaceId}
            expectation={record.data.expectation}
          />
        ) : null}
      </div>
      {problem ? null : <RecordBody record={record} range={range} workspaceId={workspaceId} />}
    </div>
  );
}

/** From and To, labels above; what is wrong with the range, if anything, under To. */
export function RangeFields({
  range,
  problem,
  onChange,
}: {
  range: DayRange;
  problem: ReturnType<typeof rangeProblem>;
  onChange: (range: DayRange) => void;
}) {
  const { t } = useT();
  const id = useId();
  const toId = `${id}-to`;
  return (
    <fieldset className="flex flex-wrap items-start gap-3">
      <legend className="sr-only">{t('attendance.range.label')}</legend>
      <Field label={t('attendance.range.from')} id={`${id}-from`} className="w-44">
        <input
          id={`${id}-from`}
          type="date"
          value={range.from}
          onChange={(event) => onChange({ ...range, from: event.target.value })}
          className={FIELD}
        />
      </Field>
      <Field
        label={t('attendance.range.to')}
        id={toId}
        error={problem ? t(problem, { n: ATTENDANCE_DAYS_MAX }) : null}
        className="w-44"
      >
        <input
          id={toId}
          type="date"
          value={range.to}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? errorId(toId) : undefined}
          onChange={(event) => onChange({ ...range, to: event.target.value })}
          className={FIELD}
        />
      </Field>
    </fieldset>
  );
}

type Query = ReturnType<typeof useAttendance>;

/** The record for the range: an error, a placeholder while it loads, or what it says. */
function RecordBody({
  record,
  range,
  workspaceId,
}: {
  record: Query;
  range: DayRange;
  workspaceId: string;
}) {
  const { t } = useT();
  if (record.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('attendance.failed')}
      </p>
    );
  }
  if (record.isPending) {
    return (
      <div aria-hidden="true" className="h-32 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  const { expectation } = record.data;
  if (record.data.meetings.length === 0) {
    return (
      <div className="space-y-2">
        <p className={EMPTY_BOX}>{t('attendance.empty')}</p>
        {expectation === null ? null : (
          <p className="max-w-[60ch] text-sm text-muted">
            {t('attendance.expectation.asks', { percent: expectation })}
          </p>
        )}
      </div>
    );
  }
  return record.data.mayKeep ? (
    <KeeperView data={record.data} range={range} />
  ) : (
    <MemberView data={record.data} workspaceId={workspaceId} />
  );
}

/**
 * A member's own count, "You were present at 4 of 6 meetings with
 * attendance taken in this range.", then each of those meetings, earliest
 * first, marked present or not.
 */
function MemberView({ data, workspaceId }: { data: AttendanceRecord; workspaceId: string }) {
  const { t, plural } = useT();
  const own = ownMeetings(data.meetings, data.mine?.meetingIds ?? []);
  return (
    <section
      aria-labelledby="attendance-mine"
      className="max-w-[60ch] rounded-xl border border-line/70 bg-raised px-4 py-4 shadow-card"
    >
      <h2 id="attendance-mine" className="text-sm text-content">
        {plural('attendance.mine', data.meetings.length, { present: data.mine?.present ?? 0 })}
      </h2>
      {data.expectation === null ? null : (
        <OwnExpectation
          present={data.mine?.present ?? 0}
          meetings={data.meetings.length}
          expectation={data.expectation}
        />
      )}
      <ul className="mt-3 divide-y divide-line/60 text-sm" data-attendance-mine>
        {own.map((meeting) => (
          <li key={meeting.id} className="flex items-center justify-between gap-3 py-1.5">
            <Link
              href={meetingHref(workspaceId, meeting.id)}
              className="inline-flex min-h-6 min-w-0 items-center rounded font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              <span className="min-w-0 truncate">{meeting.title}</span>
            </Link>
            <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted">
              <span>{formatDate(meeting.startsAt)}</span>
              <span className={meeting.present ? 'text-content' : undefined}>
                {t(meeting.present ? 'attendance.own.present' : 'attendance.own.absent')}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The keeper's view: how many meetings had attendance taken, everyone on
 * the roster most often present first with their share, and a CSV of it.
 * With an expectation set: how many are below it, a filter for them, and
 * a mark in words on each of their lines.
 */
function KeeperView({ data, range }: { data: AttendanceRecord; range: DayRange }) {
  const { t, plural, locale } = useT();
  const [chosen, setChosen] = useState<ExpectationFilter>('all');
  const total = data.meetings.length;
  const { expectation } = data;
  const lines = sortedLines(data.people);
  const filter = expectation === null ? 'all' : chosen;
  const shown = filterByExpectation(lines, total, expectation, filter);
  const today = localToday();
  const days = { from: dayWords(range.from, today, locale), to: dayWords(range.to, today, locale) };
  return (
    <section aria-labelledby="attendance-everyone" className="space-y-3">
      <h2 id="attendance-everyone" className="sr-only">
        {t('attendance.everyone')}
      </h2>
      <p className="max-w-[60ch] text-pretty text-sm text-muted">{t('attendance.keeperLead')}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-content">{plural('attendance.meetings', total)}</p>
        {lines.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            className={ACTION}
            data-attendance-csv
            aria-label={t('attendance.csv.downloadFor', days)}
            onClick={() =>
              saveFile(
                attendanceCsvName(range),
                attendanceCsv(lines, total, locale, expectation),
                'text/csv;charset=utf-8',
              )
            }
          >
            <DownloadSimpleIcon size={14} aria-hidden="true" />
            {t('attendance.csv.download')}
          </Button>
        ) : null}
      </div>
      {expectation !== null && lines.length > 0 ? (
        <ExpectationSummary
          lines={lines}
          meetings={total}
          expectation={expectation}
          filter={filter}
          onFilter={setChosen}
        />
      ) : null}
      {lines.length === 0 ? (
        <p className={EMPTY_BOX}>{t('attendance.roster.empty')}</p>
      ) : shown.length === 0 ? (
        <p className={EMPTY_BOX}>{t('attendance.filter.noneBelow')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
          <table className="w-full sm:min-w-[32rem] text-left text-sm">
            <caption className="sr-only">{t('attendance.caption', days)}</caption>
            <thead className="border-b border-line/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  {t('attendance.col.name')}
                </th>
                <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
                  {t('attendance.col.username')}
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  {t('attendance.col.present')}
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  {t('attendance.col.share')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/50">
              {shown.map((line) => (
                <tr key={line.id} className="align-top">
                  <th scope="row" className="px-4 py-2.5 font-medium text-content">
                    {line.name}
                  </th>
                  <td className="hidden px-4 py-2.5 text-muted sm:table-cell">@{line.username}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-content">
                    {line.present}
                  </td>
                  <ShareCell line={line} total={total} expectation={expectation} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** A line's share, and under it "Below 60%" when it is below the expectation: words, not colour alone. */
function ShareCell({
  line,
  total,
  expectation,
}: {
  line: AttendanceLine;
  total: number;
  expectation: number | null;
}) {
  const { t, locale } = useT();
  const below = standingOf(line.present, total, expectation) === 'below';
  return (
    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">
      {shareWords(line.present, total, locale)}
      {below ? (
        <span className="block text-xs text-content" data-attendance-below>
          {t('attendance.expectation.belowMark', { percent: expectation ?? 0 })}
        </span>
      ) : null}
    </td>
  );
}
