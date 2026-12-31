'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { reviewDay, reviewedDay } from '../documents/review-model.ts';
import { AnswerForm } from './survey-answer-form.tsx';
import { SurveyManager } from './survey-manager.tsx';
import { surveysHref } from './survey-model.ts';
import { closedDay, SurveyState } from './survey-parts.tsx';
import { SurveyResults } from './survey-results.tsx';
import { type SurveyPage, useSurvey } from './use-surveys.ts';

const BACK =
  'inline-flex items-center gap-1 rounded text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One survey: its title, introduction and closing day; for someone asked
 * who has not answered while it is open, the form; for owners and admins,
 * how many have answered, who has not, a reminder and Close now; and the
 * results to whoever may read them.
 */
export function SurveyDetail({ workspaceId, surveyId }: { workspaceId: string; surveyId: string }) {
  const { t } = useT();
  const one = useSurvey(workspaceId, surveyId);
  const survey = one.data?.survey;
  usePageTitle(survey ? survey.title : null, t('nav.surveys'));
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href={surveysHref(workspaceId)} className={BACK}>
        <span aria-hidden="true">←</span> {t('surveys.all')}
      </Link>
      {one.error instanceof ApiError && one.error.status === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('surveys.gone')}</p>
      ) : one.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('surveys.loadFailed')}
        </p>
      ) : !survey ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-2/3 rounded-md bg-raised" />
          <div className="mt-8 h-48 rounded-xl border border-line/50 bg-raised/60" />
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} survey={survey} />
      )}
    </div>
  );
}

function Loaded({ workspaceId, survey }: { workspaceId: string; survey: SurveyPage }) {
  const [justSent, setJustSent] = useState(false);
  const open = survey.state === 'open';
  const mayAnswer = open && survey.me.asked && survey.me.answeredOn === null;
  return (
    <article className="mt-5 space-y-6">
      <Heading survey={survey} />
      {mayAnswer ? (
        <AnswerForm workspaceId={workspaceId} survey={survey} onSent={() => setJustSent(true)} />
      ) : (
        <YourPart survey={survey} justSent={justSent} />
      )}
      {survey.canManage ? <SurveyManager workspaceId={workspaceId} survey={survey} /> : null}
      {survey.results ? <SurveyResults survey={survey} results={survey.results} /> : null}
    </article>
  );
}

function Heading({ survey }: { survey: SurveyPage }) {
  const { t } = useT();
  const opened = reviewedDay(String(survey.createdAt));
  return (
    <header className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h1 className="min-w-0 text-balance break-words text-xl font-semibold tracking-tight text-content">
          {survey.title}
        </h1>
        <SurveyState state={survey.state} />
      </div>
      <p className="text-xs text-muted">
        {survey.createdByName
          ? t('surveys.openedBy', { name: survey.createdByName, day: opened })
          : t('surveys.openedOn', { day: opened })}{' '}
        {survey.state === 'open'
          ? t('surveys.closesAfterFull', { day: reviewDay(survey.closesOn) })
          : t('surveys.closedOnFull', { day: closedDay(survey) })}
      </p>
      {survey.intro ? (
        <p className="max-w-[65ch] whitespace-pre-line text-pretty text-sm leading-relaxed text-content">
          {survey.intro}
        </p>
      ) : null}
    </header>
  );
}

/** For someone who may not answer now: thanks, when they answered, or why not. */
function YourPart({ survey, justSent }: { survey: SurveyPage; justSent: boolean }) {
  const { t } = useT();
  if (justSent) {
    return (
      <p
        role="status"
        data-survey-thanks=""
        className="rounded-lg bg-accent/10 px-4 py-3 text-sm text-content"
      >
        {t('surveys.thanks')}
      </p>
    );
  }
  const answeredOn = survey.me.answeredOn;
  const said = answeredOn
    ? t('surveys.answeredBefore', { day: reviewDay(answeredOn) })
    : survey.me.asked
      ? t('surveys.closedNotAnswered')
      : t('surveys.notAsked');
  const later = survey.state === 'open' && !survey.results;
  return (
    <div className="space-y-1 rounded-lg bg-content/[0.04] px-4 py-3 text-sm text-content">
      <p>{said}</p>
      {later ? <p className="text-xs text-muted">{t('surveys.resultsLater')}</p> : null}
    </div>
  );
}
