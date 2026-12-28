'use client';

import {
  contracts,
  MILESTONES_PER_BOARD,
  SYLLABUS_ICS_MAX,
  SYLLABUS_ITEMS_MAX,
  SYLLABUS_PROBLEMS_MAX,
  SYLLABUS_TEXT_MAX,
  SYLLABUS_TITLE_MAX,
  type SyllabusIcsNote,
  syllabusFromIcs,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { type CourseDetail, refusalText } from './courses-model.ts';
import { CARD, FIELD } from './courses-view.tsx';
import {
  type CourseSchedule as Published,
  rhythmLine,
  type SchedulePreview,
  scheduleDay,
  scheduleKeys,
} from './schedule-model.ts';

/** The caps the problem and note words name. */
const CAPS = {
  max: SYLLABUS_TITLE_MAX,
  items: SYLLABUS_ITEMS_MAX,
  boardMax: MILESTONES_PER_BOARD,
  problems: SYLLABUS_PROBLEMS_MAX,
};

const EXAMPLE = '2027-02-01 Check in\n2027-02-03 Project proposal\n17 Feb 2027 First prototype';

/** The schedule as lines to edit again: one a line, ISO dates. */
const textOf = (schedule: NonNullable<Published['schedule']>) =>
  schedule.items.map((item) => `${item.on} ${item.title}`).join('\n');

/**
 * "Schedule": the term's dates pasted or read from a calendar file,
 * checked line by line, then published for the teams to add. Publishing
 * changes no team; each team's owners or admins choose.
 */
export function CourseScheduleSection({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const id = useId();
  const courseId = data.course.id;
  const published = useQuery({
    queryKey: scheduleKeys.course(courseId),
    queryFn: () => call(contracts['courses.schedule.get'], { params: { courseId } }),
  });
  return (
    <section aria-labelledby={`${id}-schedule`} className={CARD}>
      <h2 id={`${id}-schedule`} className="text-sm font-medium text-content">
        {t('courseSchedule.title')}
      </h2>
      <div className="mt-1 max-w-[65ch] space-y-1 text-xs leading-relaxed text-muted">
        <p>{t('courseSchedule.lead')}</p>
        <p>{t('courseSchedule.consent')}</p>
      </div>
      {published.data?.schedule ? <PublishedLine published={published.data} /> : null}
      {published.data ? (
        <ScheduleForm
          key={published.data.schedule?.version ?? 0}
          courseId={courseId}
          initial={published.data.schedule ? textOf(published.data.schedule) : ''}
        />
      ) : null}
      {published.isError ? (
        <div className="mt-2">
          <InlineError>{t('courses.failed')}</InlineError>
        </div>
      ) : null}
    </section>
  );
}

function PublishedLine({ published }: { published: Published }) {
  const { t, plural } = useT();
  const schedule = published.schedule;
  if (!schedule) return null;
  return (
    <p className="mt-3 text-sm text-content tabular-nums">
      {t('courseSchedule.published', {
        version: schedule.version,
        when: formatDay(schedule.publishedAt),
      })}{' '}
      {plural('courseSchedule.teamsAdded', published.teams.linked, {
        added: published.teams.added,
      })}
    </p>
  );
}

function ScheduleForm({ courseId, initial }: { courseId: string; initial: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const [text, setText] = useState(initial);
  const [notes, setNotes] = useState<SyllabusIcsNote[]>([]);
  const [preview, setPreview] = useState<{ text: string; answer: SchedulePreview } | null>(null);
  const check = useMutation({
    mutationFn: (asked: string) =>
      call(contracts['courses.schedule.preview'], { params: { courseId }, body: { text: asked } }),
    onSuccess: (answer, asked) => setPreview({ text: asked, answer }),
  });
  const publish = useMutation({
    mutationFn: () =>
      call(contracts['courses.schedule.publish'], { params: { courseId }, body: { text } }),
    onSuccess: () => client.invalidateQueries({ queryKey: scheduleKeys.course(courseId) }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!check.isPending && text.trim()) check.mutate(text);
  };
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    // Only as much as is ever read, so a huge file never fills the tab's memory.
    const read = await file.slice(0, SYLLABUS_ICS_MAX + 1).text();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const fromCalendar = /\.ics$/i.test(file.name) || /^\s*BEGIN:VCALENDAR/i.test(read);
    const next = fromCalendar ? syllabusFromIcs(read, zone) : { text: read, notes: [] };
    setNotes(next.notes);
    setText(next.text.slice(0, SYLLABUS_TEXT_MAX));
    setPreview(null);
  };
  const current = preview && preview.text === text ? preview.answer : null;
  const ready = current !== null && current.problems.length === 0 && current.items.length > 0;
  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <label className="block text-xs text-muted">
        {t('courseSchedule.paste')}
        <textarea
          value={text}
          maxLength={SYLLABUS_TEXT_MAX}
          rows={7}
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
          className={`mt-1 ${FIELD} font-mono text-xs`}
          placeholder={EXAMPLE}
        />
      </label>
      <label className="block text-xs text-muted">
        {t('courseSchedule.upload')}
        <input
          type="file"
          accept=".ics,text/calendar,.txt,text/plain"
          onChange={choose}
          className="mt-1 block min-h-10 text-sm text-content file:mr-3 file:rounded-md file:border file:border-line file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-content"
        />
      </label>
      <IcsNotes notes={notes} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={check.isPending || !text.trim()} className="min-h-10">
          {check.isPending ? t('courseSchedule.checking') : t('courseSchedule.check')}
        </Button>
        {ready ? (
          <Button
            type="button"
            variant="primary"
            disabled={publish.isPending}
            className="min-h-10"
            onClick={() => publish.mutate()}
          >
            {publish.isPending ? t('courseSchedule.publishing') : t('courseSchedule.publish')}
          </Button>
        ) : null}
      </div>
      <div aria-live="polite">
        {current ? <PreviewAnswer answer={current} /> : null}
        {check.error || publish.error ? (
          <InlineError>
            {refusalText(check.error ?? publish.error, t('courses.failed'))}
          </InlineError>
        ) : null}
      </div>
    </form>
  );
}

function IcsNotes({ notes }: { notes: readonly SyllabusIcsNote[] }) {
  const { t } = useT();
  if (notes.length === 0) return null;
  return (
    <div>
      <p className="text-xs text-content">{t('courseSchedule.icsLeft')}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">
        {notes.map((note) => (
          <li key={`${note.line}-${note.note}`}>
            {t('courseSchedule.icsLine', {
              line: note.line,
              note: t(`courseSchedule.ics.${note.note}`, CAPS),
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PreviewAnswer({ answer }: { answer: SchedulePreview }) {
  const { t, plural, locale } = useT();
  return (
    <div className="space-y-3 text-sm">
      {answer.problems.length > 0 ? (
        <div role="alert">
          <p className="text-danger-soft">{t('courseSchedule.problems')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-content">
            {answer.problems.map((problem) => (
              <li key={`${problem.line}-${problem.problem}`}>
                {t('courseSchedule.problemLine', {
                  line: problem.line,
                  problem: t(`courseSchedule.problem.${problem.problem}`, CAPS),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {answer.items.length > 0 ? (
        <div>
          <p className="text-xs text-muted">
            {plural('courseSchedule.found', answer.items.length)}
          </p>
          <ScheduleList items={answer.items} />
        </div>
      ) : answer.problems.length === 0 ? (
        <p className="text-xs text-muted">{t('courseSchedule.nothing')}</p>
      ) : null}
      {answer.checkins ? (
        <p className="max-w-[65ch] text-xs leading-relaxed text-content">
          {rhythmLine(answer.checkins, locale)} {t('courseSchedule.rhythmKeeps')}
        </p>
      ) : null}
    </div>
  );
}

/** A schedule's items, one a row: the day, what kind, and the title. */
function ScheduleList({
  items,
}: {
  items: readonly { on: string; kind: 'milestone' | 'checkin'; title: string }[];
}) {
  const { t } = useT();
  return (
    <ul className="mt-2 divide-y divide-line/60 rounded-lg border border-line/70">
      {items.map((item) => (
        <li
          key={`${item.on}-${item.kind}-${item.title}`}
          className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2"
        >
          <span className="w-32 shrink-0 text-xs tabular-nums text-muted">
            {scheduleDay(item.on)}
          </span>
          <span className="text-sm text-content">{item.title}</span>
          <span className="ml-auto text-xs text-faint">
            {t(
              item.kind === 'checkin'
                ? 'courseSchedule.kind.checkin'
                : 'courseSchedule.kind.milestone',
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
