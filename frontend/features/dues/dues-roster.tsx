'use client';

import { CopyIcon, DownloadSimpleIcon } from '@phosphor-icons/react';
import { DUES_NOTE_MAX, type DuesMark } from '@robis/shared';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { useCopy } from '../../lib/use-copy.ts';
import { FIELD } from '../reimbursements/field.tsx';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { duesCsv, duesCsvName } from './dues-csv.ts';
import {
  countWords,
  filterRoster,
  type MarkFacts,
  markedByWords,
  type RosterFilter,
  rosterCounts,
  STATUS_LABELS,
  unmarkedMentions,
} from './dues-model.ts';
import { type DuesLine, type DuesPeriod, useMarks, useRoster } from './use-dues.ts';

/** A roster line's mark with its day the reader's own, for the words. */
function factsOf(line: DuesLine): MarkFacts | null {
  const { mark } = line;
  return mark
    ? {
        status: mark.status,
        markedOn: localDayOf(new Date(mark.markedAt)),
        markedByName: mark.markedBy?.name ?? null,
      }
    : null;
}

/** A roster line as the CSV reads it, its mark's day the reader's own. */
function csvLine(line: DuesLine) {
  const facts = factsOf(line);
  return {
    member: line.member,
    mark: facts && line.mark ? { ...facts, note: line.mark.note } : null,
  };
}

/**
 * Copy everyone not marked yet as @names, to paste into a reminder in a
 * room or a message. Nothing is sent: the keeper chooses where it goes.
 */
function CopyUnmarked({ mentions }: { mentions: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <Button
      size="sm"
      variant="ghost"
      className={ACTION}
      data-dues-copy-unmarked
      onClick={() => void copy(mentions)}
    >
      <CopyIcon size={14} aria-hidden="true" />
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.copied')
          : said === 'failed'
            ? t('copy.failed')
            : t('dues.copyUnmarked')}
      </span>
    </Button>
  );
}

/** Each row's buttons are at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * One period's roster, for whoever keeps the record: every member by name,
 * their mark and who made it when, with Mark paid, Waive and Undo each
 * named for the person, and a short note on a mark. How the roster stands
 * sits above it, with a filter for those not marked yet. An archived
 * period is read only.
 */
export function DuesRoster({ workspaceId, period }: { workspaceId: string; period: DuesPeriod }) {
  const { t, locale } = useT();
  const roster = useRoster(workspaceId, period.id);
  const [filter, setFilter] = useState<RosterFilter>('all');
  const marks = useMarks(workspaceId, period.id);
  const failed = marks.mark.isError || marks.unmark.isError;

  if (roster.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('dues.rosterFailed')}
      </p>
    );
  }
  if (roster.isPending) {
    return (
      <div aria-hidden="true" className="h-32 rounded-xl border border-line/50 bg-raised/60" />
    );
  }

  const lines = roster.data.roster;
  const counts = rosterCounts(lines);
  const shown = filterRoster(lines, filter);
  const readOnly = period.archivedAt !== null;
  const today = localDayOf(new Date());

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap gap-x-3 text-sm tabular-nums text-muted">
          {countWords(counts, locale).map((words) => (
            <span key={words}>{words}</span>
          ))}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <fieldset className="flex min-w-0 flex-wrap gap-1.5">
            <legend className="sr-only">{t('dues.filter.label')}</legend>
            {(['all', 'unmarked'] as const).map((choice) => (
              <Button
                key={choice}
                size="sm"
                className={ACTION}
                variant={choice === filter ? 'secondary' : 'ghost'}
                aria-pressed={choice === filter}
                onClick={() => setFilter(choice)}
              >
                {t(choice === 'all' ? 'dues.filter.all' : 'dues.filter.unmarked')}
                {choice === 'unmarked' ? (
                  <span className="tabular-nums text-accent-soft">{counts.unmarked}</span>
                ) : null}
              </Button>
            ))}
          </fieldset>
          {lines.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              className={ACTION}
              data-dues-csv
              aria-label={t('dues.csv.downloadFor', { name: period.name })}
              onClick={() =>
                saveFile(
                  duesCsvName(period.name, today),
                  duesCsv(period, lines.map(csvLine), locale),
                  'text/csv;charset=utf-8',
                )
              }
            >
              <DownloadSimpleIcon size={14} aria-hidden="true" />
              {t('dues.csv.download')}
            </Button>
          ) : null}
          {!readOnly && counts.unmarked > 0 ? (
            <CopyUnmarked mentions={unmarkedMentions(lines)} />
          ) : null}
        </div>
      </div>
      {failed ? <InlineError>{t('dues.markFailed')}</InlineError> : null}
      {shown.length === 0 ? (
        <p className="rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card">
          {t(lines.length === 0 ? 'dues.roster.empty' : 'dues.roster.allMarked')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
          <table className="w-full sm:min-w-[36rem] text-left text-sm">
            <caption className="sr-only">{t('dues.roster.caption', { name: period.name })}</caption>
            <thead className="border-b border-line/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  {t('dues.roster.name')}
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  {t('dues.roster.status')}
                </th>
                <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
                  {t('dues.roster.marked')}
                </th>
                {readOnly ? null : (
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('dues.roster.actions')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/50">
              {shown.map((line) => (
                <RosterRow
                  key={line.member.id}
                  line={line}
                  today={today}
                  readOnly={readOnly}
                  marks={marks}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type Marks = ReturnType<typeof useMarks>;

function RosterRow({
  line,
  today,
  readOnly,
  marks,
}: {
  line: DuesLine;
  today: string;
  readOnly: boolean;
  marks: Marks;
}) {
  const { t, locale } = useT();
  const { member, mark } = line;
  const marked = markedByWords(factsOf(line), today, locale);
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-2.5 font-medium text-content">
        {member.name}
        <span className="block text-xs font-normal text-faint">@{member.username}</span>
      </th>
      <td className="px-4 py-2.5 text-content">
        {t(STATUS_LABELS[mark?.status ?? 'unmarked'])}
        {mark?.note ? <span className="block text-xs text-muted">{mark.note}</span> : null}
        {marked ? <span className="block text-xs text-muted sm:hidden">{marked}</span> : null}
      </td>
      <td className="hidden px-4 py-2.5 text-xs text-muted sm:table-cell">{marked}</td>
      {readOnly ? null : (
        <td className="px-4 py-2.5">
          <RowActions line={line} marks={marks} />
        </td>
      )}
    </tr>
  );
}

/**
 * A line's buttons, each named for the person: Mark paid and Waive where
 * the mark is not that already, and Note and Undo once there is one.
 */
function RowActions({ line, marks }: { line: DuesLine; marks: Marks }) {
  const { t } = useT();
  const [noting, setNoting] = useState(false);
  const { member, mark } = line;
  const busy = marks.mark.isPending || marks.unmark.isPending;
  const set = (status: DuesMark) =>
    marks.mark.mutate({ memberId: member.id, status, note: mark?.note ?? null });
  const action = (label: string, named: string, onClick: () => void, primary = false) => (
    <Button
      size="sm"
      variant={primary ? 'secondary' : 'ghost'}
      className={ACTION}
      disabled={busy}
      aria-label={named}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  if (noting && mark) {
    return (
      <NoteEditor
        name={member.name}
        note={mark.note}
        busy={busy}
        onSave={(note) =>
          marks.mark.mutate(
            { memberId: member.id, status: mark.status, note },
            { onSuccess: () => setNoting(false) },
          )
        }
        onCancel={() => setNoting(false)}
      />
    );
  }
  const name = { name: member.name };
  return (
    <div className="flex flex-wrap gap-1.5">
      {mark?.status === 'paid'
        ? null
        : action(t('dues.markPaid'), t('dues.markPaidFor', name), () => set('paid'), true)}
      {mark?.status === 'waived'
        ? null
        : action(t('dues.waive'), t('dues.waiveFor', name), () => set('waived'))}
      {mark ? action(t('dues.note'), t('dues.noteFor', name), () => setNoting(true)) : null}
      {mark
        ? action(t('dues.undo'), t('dues.undoFor', name), () => marks.unmark.mutate(member.id))
        : null}
    </div>
  );
}

/** A short note on someone's mark, saved with the mark as it stands. */
function NoteEditor({
  name,
  note,
  busy,
  onSave,
  onCancel,
}: {
  name: string;
  note: string | null;
  busy: boolean;
  onSave: (note: string | null) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [text, setText] = useState(note ?? '');
  return (
    <form
      className="flex flex-wrap items-end gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(text.trim() || null);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t('dues.noteLabel', { name })}
      </label>
      <input
        id={id}
        maxLength={DUES_NOTE_MAX}
        value={text}
        aria-describedby={`${id}-seen`}
        onChange={(event) => setText(event.target.value)}
        className={`${FIELD} max-w-[16rem]`}
      />
      <p id={`${id}-seen`} className="basis-full text-xs text-muted">
        {t('dues.noteSeen', { name })}
      </p>
      <Button type="submit" size="sm" className={ACTION} disabled={busy}>
        {t('dues.noteSave')}
      </Button>
      <Button size="sm" variant="ghost" className={ACTION} onClick={onCancel}>
        {t('dues.noteCancel')}
      </Button>
    </form>
  );
}
