'use client';

import {
  contracts,
  SURVEY_AUDIENCES,
  SURVEY_INTRO_MAX,
  SURVEY_TITLE_MAX,
  type SurveyAudience,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { AttendeePicker, Field, INPUT, toggled } from '../meetings/meeting-form-parts.tsx';
import {
  aWeekOn,
  blankValues,
  bodyOf,
  formProblem,
  type SurveyStart,
  type SurveyValues,
  startValues,
} from './survey-model.ts';
import { QuestionsEditor } from './survey-questions-editor.tsx';
import { useCreateSurvey } from './use-surveys.ts';

/** Why the form will not send, said under it. */
const PROBLEM_WORDS: Record<NonNullable<ReturnType<typeof formProblem>>, MessageKey> = {
  title: 'surveys.form.titleNeeded',
  prompt: 'surveys.form.promptNeeded',
  people: 'surveys.form.pickSomeone',
  day: 'surveys.form.dayNeeded',
  questions: 'surveys.form.questionNeeded',
};

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * A new survey: start blank, from the board self-evaluation or from a
 * meeting review, then write, reorder and remove its questions, choose
 * who is asked and the last day to answer. Says plainly how answers are
 * kept. Given `review` (a meeting's own review, from its card), it starts
 * there, and picking Meeting review again brings back its title and
 * introduction.
 */
export function SurveyForm({
  workspaceId,
  review,
  onDone,
  onCancel,
}: {
  workspaceId: string;
  review?: SurveyValues;
  onDone: (surveyId: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const [values, setValues] = useState<SurveyValues>(() => review ?? blankValues(aWeekOn()));
  const [start, setStart] = useState<SurveyStart>(review ? 'review' : 'blank');
  const [tried, setTried] = useState(false);
  const create = useCreateSurvey(workspaceId);
  const set = (change: Partial<SurveyValues>) => setValues((now) => ({ ...now, ...change }));
  const problem = formProblem(values);

  function pickStart(next: SurveyStart) {
    setStart(next);
    setValues((now) => startValues(next, now, t, review));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (create.isPending || problem) return;
    create.mutate(bodyOf(values), { onSuccess: (answer) => onDone(answer.survey.id) });
  }

  const error = failure(create.error, t('surveys.failed'));
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <StartFrom start={start} onPick={pickStart} />
      <TitleAndIntro values={values} onChange={set} />
      <QuestionsEditor questions={values.questions} onChange={(questions) => set({ questions })} />
      <Audience workspaceId={workspaceId} values={values} onChange={set} />
      <ClosingDay value={values.closesOn} onChange={(closesOn) => set({ closesOn })} />
      <p className="rounded-md bg-content/[0.04] px-3 py-2 text-xs text-muted">
        {t('surveys.form.privacy')}
      </p>
      {tried && problem ? <InlineError>{t(PROBLEM_WORDS[problem])}</InlineError> : null}
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line/60 pt-3">
        <Button variant="ghost" onClick={onCancel}>
          {t('surveys.form.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={create.isPending}>
          {t(create.isPending ? 'surveys.form.creating' : 'surveys.form.create')}
        </Button>
      </div>
    </form>
  );
}

const STARTS: readonly { start: SurveyStart; name: MessageKey; help?: MessageKey }[] = [
  { start: 'blank', name: 'surveys.form.blank' },
  { start: 'board', name: 'surveys.form.template', help: 'surveys.form.templateHelp' },
  { start: 'review', name: 'surveys.form.review', help: 'surveys.form.reviewHelp' },
];

/** A blank survey, or a ready-made one in the reader's words. */
function StartFrom({
  start,
  onPick,
}: {
  start: SurveyStart;
  onPick: (start: SurveyStart) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-medium text-muted">{t('surveys.form.start')}</legend>
      <div className="grid gap-1.5 sm:grid-cols-3">
        {STARTS.map((each) => (
          <Choice
            key={each.start}
            name="survey-start"
            checked={start === each.start}
            onPick={() => onPick(each.start)}
          >
            <span className="block text-sm text-content">{t(each.name)}</span>
            {each.help ? <span className="block text-xs text-faint">{t(each.help)}</span> : null}
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

function TitleAndIntro({
  values,
  onChange,
}: {
  values: SurveyValues;
  onChange: (change: Partial<SurveyValues>) => void;
}) {
  const { t } = useT();
  const titleId = useId();
  const introId = useId();
  return (
    <div className="space-y-3">
      <Field id={titleId} label={t('surveys.form.title')}>
        <input
          id={titleId}
          value={values.title}
          maxLength={SURVEY_TITLE_MAX}
          onChange={(event) => onChange({ title: event.target.value })}
          className={INPUT}
        />
      </Field>
      <Field id={introId} label={t('surveys.form.intro')} optional>
        <textarea
          id={introId}
          value={values.intro}
          maxLength={SURVEY_INTRO_MAX}
          rows={3}
          onChange={(event) => onChange({ intro: event.target.value })}
          className={`${INPUT} resize-y`}
        />
      </Field>
    </div>
  );
}

const AUDIENCE_HELP: Partial<Record<SurveyAudience, MessageKey>> = {
  everyone: 'surveys.audienceHelp.everyone',
  voting_seats: 'surveys.audienceHelp.voting_seats',
};

/** Every member, the holders of voting seats today, or members chosen by name. */
function Audience({
  workspaceId,
  values,
  onChange,
}: {
  workspaceId: string;
  values: SurveyValues;
  onChange: (change: Partial<SurveyValues>) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-medium text-muted">{t('surveys.form.who')}</legend>
      {SURVEY_AUDIENCES.map((audience) => {
        const help = AUDIENCE_HELP[audience];
        return (
          <Choice
            key={audience}
            name="survey-audience"
            checked={values.audience === audience}
            onPick={() => onChange({ audience })}
          >
            <span className="block text-sm text-content">{t(`surveys.audience.${audience}`)}</span>
            {help ? <span className="block text-xs text-faint">{t(help)}</span> : null}
          </Choice>
        );
      })}
      {values.audience === 'chosen' ? (
        <ChosenPeople
          workspaceId={workspaceId}
          chosen={values.chosen}
          onToggle={(userId) => onChange({ chosen: toggled(values.chosen, userId) })}
        />
      ) : null}
    </fieldset>
  );
}

/** The workspace's members to choose from: never a guest or an agent, who are not asked. */
function ChosenPeople({
  workspaceId,
  chosen,
  onToggle,
}: {
  workspaceId: string;
  chosen: ReadonlySet<string>;
  onToggle: (userId: string) => void;
}) {
  const { t } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  return (
    <AttendeePicker
      legend={t('surveys.form.people')}
      members={(members.data?.members ?? []).filter(
        (member) => member.kind !== 'agent' && member.role !== 'GUEST',
      )}
      currentUserId={null}
      chosen={chosen}
      onToggle={onToggle}
    />
  );
}

function ClosingDay({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const { t } = useT();
  const id = useId();
  const helpId = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {t('surveys.form.closesOn')}
      </label>
      <input
        id={id}
        type="date"
        min={localToday()}
        value={value}
        aria-describedby={helpId}
        onChange={(event) => onChange(event.target.value)}
        className={`${INPUT} max-w-[12rem]`}
      />
      <p id={helpId} className="text-xs text-faint">
        {t('surveys.form.closesHelp')}
      </p>
    </div>
  );
}

function Choice({
  name,
  checked,
  onPick,
  children,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-6 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-content/5">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onPick}
        className="mt-1 accent-accent"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}
