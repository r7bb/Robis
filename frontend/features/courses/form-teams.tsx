'use client';

import {
  contracts,
  MINIMUM_AGE,
  type ResponseOf,
  ROSTER_TEXT_MAX,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type CourseDetail, coursesKeys, type Proposal, refusalText } from './courses-model.ts';
import { CARD, FIELD } from './courses-view.tsx';
import { ProposalEditor } from './proposal-editor.tsx';

type Proposed = ResponseOf<(typeof contracts)['courses.roster.propose']>;

/**
 * "Form teams": a roster pasted or uploaded, teams proposed from skills and
 * free times alone, arranged by hand, then made. Says plainly what is read,
 * what is kept and for how long.
 */
export function FormTeams({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const id = useId();
  const courseId = data.course.id;
  const roster = useQuery({
    queryKey: coursesKeys.roster(courseId),
    queryFn: () => call(contracts['courses.roster.get'], { params: { courseId } }),
  });
  return (
    <section aria-labelledby={`${id}-form`} className={CARD}>
      <h2 id={`${id}-form`} className="text-sm font-medium text-content">
        {t('formTeams.title')}
      </h2>
      <div className="mt-1 max-w-[65ch] space-y-1 text-xs leading-relaxed text-muted">
        <p>{t('formTeams.lead')}</p>
        <p>{t('formTeams.fair')}</p>
        <p>{t('formTeams.personal')}</p>
        <p>{t('formTeams.age', { age: MINIMUM_AGE })}</p>
      </div>
      {roster.data?.proposal ? (
        <ProposalEditor
          key={proposalKey(roster.data.proposal)}
          data={data}
          proposal={roster.data.proposal}
        />
      ) : roster.data ? (
        <RosterForm courseId={courseId} />
      ) : null}
    </section>
  );
}

/** A proposal's identity, so a new one starts the editor afresh. */
const proposalKey = (proposal: Proposal) => proposal.people.map((person) => person.id).join();

function RosterForm({ courseId }: { courseId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const [csv, setCsv] = useState('');
  const [min, setMin] = useState(4);
  const [max, setMax] = useState(5);
  const [allowed, setAllowed] = useState(false);
  const [answer, setAnswer] = useState<Proposed | null>(null);
  const propose = useMutation({
    mutationFn: () =>
      call(contracts['courses.roster.propose'], {
        params: { courseId },
        body: { csv, min, max, allowed: true },
      }),
    onSuccess: (next) => {
      setAnswer(next);
      if (next.proposal) {
        client.setQueryData(coursesKeys.roster(courseId), { proposal: next.proposal });
      }
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!propose.isPending && csv.trim() && allowed) propose.mutate();
  };
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) setCsv((await file.text()).slice(0, ROSTER_TEXT_MAX));
  };
  const size = (label: string, value: number, set: (next: number) => void) => (
    <label className="block text-xs text-muted">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={TEAM_SIZE_MIN}
        max={TEAM_SIZE_MAX}
        value={value}
        onChange={(event) => set(Number(event.target.value))}
        className={`mt-1 ${FIELD} w-24`}
      />
    </label>
  );
  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <p className="max-w-[65ch] text-xs leading-relaxed text-muted">{t('formTeams.format')}</p>
      <label className="block text-xs text-muted">
        {t('formTeams.paste')}
        <textarea
          value={csv}
          maxLength={ROSTER_TEXT_MAX}
          rows={6}
          spellCheck={false}
          onChange={(event) => setCsv(event.target.value)}
          className={`mt-1 ${FIELD} font-mono text-xs`}
          placeholder={
            'name,email,skills,free\nAda Lovelace,ada@example.edu,design;python,Mon 9-12;Wed 14-17'
          }
        />
      </label>
      <label className="block text-xs text-muted">
        {t('formTeams.upload')}
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={choose}
          className="mt-1 block min-h-10 text-sm text-content file:mr-3 file:rounded-md file:border file:border-line file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-content"
        />
      </label>
      {/* DRAFT for lawyer review: the instructor's statement (formTeams.allowed). */}
      <label className="flex min-h-10 max-w-[65ch] items-start gap-2 text-sm text-content">
        <input
          type="checkbox"
          checked={allowed}
          onChange={(event) => setAllowed(event.target.checked)}
          className="mt-1 size-4 shrink-0 accent-accent"
        />
        <span>
          {t('formTeams.allowed')}{' '}
          <span className="text-xs text-faint">{t('formTeams.allowedNote')}</span>
        </span>
      </label>
      <div className="flex flex-wrap items-end gap-3">
        {size(t('formTeams.min'), min, setMin)}
        {size(t('formTeams.max'), max, setMax)}
        <Button
          type="submit"
          variant="primary"
          disabled={propose.isPending || !csv.trim() || !allowed}
          className="min-h-10"
        >
          {propose.isPending ? t('formTeams.proposing') : t('formTeams.propose')}
        </Button>
      </div>
      <div aria-live="polite">
        {answer ? <RosterAnswer answer={answer} /> : null}
        {propose.error ? (
          <InlineError>{refusalText(propose.error, t('courses.failed'))}</InlineError>
        ) : null}
      </div>
    </form>
  );
}

function RosterAnswer({ answer }: { answer: Proposed }) {
  const { t } = useT();
  return (
    <div className="space-y-2 text-sm">
      {answer.ignored.length > 0 ? (
        <p className="text-xs text-muted">
          {t('formTeams.ignored', { columns: answer.ignored.join(', ') })}
        </p>
      ) : null}
      {answer.problems.length > 0 ? (
        <div role="alert">
          <p className="text-danger-soft">{t('formTeams.problems')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-content">
            {answer.problems.map((problem) => (
              <li key={`${problem.line}-${problem.problem}`}>
                {t('formTeams.problemLine', {
                  line: problem.line,
                  problem: t(`formTeams.problem.${problem.problem}`),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {answer.unformed ? (
        <p role="alert" className="text-danger-soft">
          {t(`formTeams.unformed.${answer.unformed}`)}
        </p>
      ) : null}
    </div>
  );
}
