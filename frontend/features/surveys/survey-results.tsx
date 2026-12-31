'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { SURVEY_MIN_ANSWERS_SHOWN, SURVEY_RATINGS } from '@robis/shared';
import { Button } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { surveyCsv, surveyCsvName } from './survey-csv.ts';
import { barShare } from './survey-model.ts';
import type { SurveyPage } from './use-surveys.ts';

type Results = NonNullable<SurveyPage['results']>;
type Result = NonNullable<Results['questions']>[number];
type Question = SurveyPage['questions'][number];

/**
 * A survey's results: totals only. While fewer than three have answered,
 * how many have and nothing else. Then, for each rating question, how
 * many gave each of 1 to 5, each number printed beside its bar, and the
 * average; for each written question, the answers in no set order and
 * without names. Its totals download as CSV.
 */
export function SurveyResults({ survey, results }: { survey: SurveyPage; results: Results }) {
  const { t, plural, locale } = useT();
  const shown = results.questions;
  return (
    <section aria-labelledby="survey-results-heading" data-survey-results="" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="survey-results-heading" className="text-sm font-semibold text-content">
          {t('surveys.results.heading')}
        </h2>
        {shown ? (
          <Button
            size="sm"
            variant="ghost"
            className="min-h-9"
            onClick={() =>
              saveFile(
                surveyCsvName(localToday()),
                surveyCsv(survey.questions, shown, locale),
                'text/csv;charset=utf-8',
              )
            }
          >
            <DownloadSimpleIcon aria-hidden="true" size={14} />
            {t('surveys.results.csv')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm tabular-nums text-muted">
        {plural('surveys.results.answered', results.answered)}
        {shown ? '' : `. ${t('surveys.results.tooFew', { min: SURVEY_MIN_ANSWERS_SHOWN })}`}
      </p>
      {shown ? (
        <ol className="space-y-3">
          {survey.questions.map((question, index) => (
            <QuestionResult
              key={question.id}
              question={question}
              n={index + 1}
              result={shown.find((result) => result.questionId === question.id)}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function QuestionResult({
  question,
  n,
  result,
}: {
  question: Question;
  n: number;
  result: Result | undefined;
}) {
  const { t, plural } = useT();
  return (
    <li className="space-y-2 rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <p className="text-xs font-medium text-muted">{t('surveys.form.question', { n })}</p>
      <p className="text-pretty break-words text-sm text-content">{question.prompt}</p>
      {!result?.shown ? (
        <p className="text-xs tabular-nums text-faint">
          {plural('surveys.results.questionTooFew', result?.answers ?? 0)}
        </p>
      ) : result.totals ? (
        <RatingTotals prompt={question.prompt} totals={result.totals} />
      ) : (
        <Texts texts={result.texts ?? []} />
      )}
    </li>
  );
}

type Totals = NonNullable<Extract<Result, { shown: true }>['totals']>;

/** A row a rating, its number of answers always printed; the bar only shows the same. */
function RatingTotals({ prompt, totals }: { prompt: string; totals: Totals }) {
  const { t, plural, locale } = useT();
  return (
    <div className="space-y-2">
      <table className="w-full border-separate border-spacing-y-1 text-sm">
        <caption className="sr-only">{t('surveys.results.caption', { prompt })}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">{t('surveys.results.rating')}</th>
            <th scope="col">{t('surveys.results.answers')}</th>
          </tr>
        </thead>
        <tbody>
          {SURVEY_RATINGS.map((rating, i) => {
            const count = totals.counts[i] ?? 0;
            return (
              <tr key={rating}>
                <th
                  scope="row"
                  className="w-24 pr-2 text-left align-middle font-normal text-muted sm:w-40"
                >
                  <span className="tabular-nums text-content">{rating}</span>
                  {rating === 1 ? <End word={t('surveys.answer.disagree')} /> : null}
                  {rating === 5 ? <End word={t('surveys.answer.agree')} /> : null}
                </th>
                <td className="align-middle">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 flex-1 overflow-hidden rounded-full bg-content/10"
                    >
                      <span
                        className="block h-full rounded-full bg-content/70"
                        style={{ width: `${barShare(count, totals.counts)}%` }}
                      />
                    </span>
                    <span className="w-6 text-right tabular-nums text-content">{count}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs tabular-nums text-muted">
        {totals.average === null
          ? plural('surveys.results.answered', totals.answers)
          : t('surveys.results.average', {
              average: totals.average.toLocaleString(locale),
              answers: plural('surveys.results.answered', totals.answers),
            })}
      </p>
    </div>
  );
}

function End({ word }: { word: string }) {
  return <span className="ml-1.5 text-xs text-faint">{word}</span>;
}

function Texts({ texts }: { texts: readonly string[] }) {
  const { t } = useT();
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-faint">{t('surveys.results.texts')}</p>
      <ul className="space-y-1.5">
        {texts.map((text, index) => (
          <li
            // The words in a new order each time: a place in the list is all that tells two apart.
            // biome-ignore lint/suspicious/noArrayIndexKey: written answers have no ids, on purpose
            key={index}
            className="whitespace-pre-line break-words rounded-md bg-content/[0.04] px-3 py-2 text-sm text-content"
          >
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
