'use client';

import { CHECKIN_ANSWERS, type CheckinAnswer } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayWords } from './checkin-answer.tsx';
import { movedText } from './checkin-model.ts';
import { useCheckinResults } from './use-checkins.ts';

const ANSWER_WORDS = {
  yes: 'checkins.answer.yes',
  partly: 'checkins.answer.partly',
  no: 'checkins.answer.no',
} as const;

/**
 * Your own results (D3): from the last round that is over, the counts of
 * yes, partly and no with the notes, never who gave which; fewer than three
 * ratings and only that teammates answered; and how each count moved since
 * the round before.
 */
export function CheckinResults({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const results = useCheckinResults(workspaceId);
  const data = results.data;

  return (
    <section aria-labelledby="checkin-results" className="mt-12">
      <h2 id="checkin-results" className="text-sm font-semibold text-content">
        {t('checkins.results.title')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">
        {t('checkins.results.privacy')}
      </p>
      {results.isError ? (
        <p role="alert" className="mt-4 text-sm text-danger-soft">
          {t('checkins.loadFailed')}
        </p>
      ) : null}
      {data && (!data.round || !data.result) ? (
        <p className="mt-4 text-sm text-muted">{t('checkins.results.none')}</p>
      ) : null}
      {data?.round && data.result ? (
        <div className="mt-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
          <p className="text-xs text-muted">
            {t('checkins.results.round', { day: dayWords(data.round.opensOn, locale) })}
          </p>
          {data.result.state === 'none' ? (
            <p className="mt-3 text-sm text-content">{t('checkins.results.nobody')}</p>
          ) : null}
          {data.result.state === 'few' ? (
            <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-content">
              {t('checkins.results.few')}
            </p>
          ) : null}
          {data.result.state === 'shown' ? (
            <>
              <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
                {CHECKIN_ANSWERS.map((answer) => (
                  <Count
                    key={answer}
                    answer={answer}
                    count={data.result?.state === 'shown' ? data.result.counts[answer] : 0}
                    moved={data.moved ? data.moved[answer] : null}
                  />
                ))}
              </dl>
              {data.previous ? (
                <p className="mt-3 text-xs text-faint">
                  {t(movedWords(data.moved), { day: dayWords(data.previous.opensOn, locale) })}
                </p>
              ) : null}
              <h3 className="mt-6 text-xs font-medium text-muted">{t('checkins.results.notes')}</h3>
              {data.result.notes.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{t('checkins.results.noNotes')}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {data.result.notes.map((entry) => (
                    <li
                      // Notes carry no id: their words and answer are who they are here.
                      key={`${entry.answer}:${entry.note}`}
                      className="flex gap-3 rounded-lg bg-surface px-3 py-2.5 text-sm leading-relaxed text-content"
                    >
                      <span className="mt-0.5 shrink-0 text-xs font-medium text-muted">
                        {t(ANSWER_WORDS[entry.answer])}
                      </span>
                      <span className="min-w-0 text-pretty">{entry.note}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** What to say under the counts about the round before. */
function movedWords(moved: Record<CheckinAnswer, number> | null) {
  if (!moved) return 'checkins.results.noCompare' as const;
  if (CHECKIN_ANSWERS.every((answer) => moved[answer] === 0)) {
    return 'checkins.results.movedNone' as const;
  }
  return 'checkins.results.moved' as const;
}

function Count({
  answer,
  count,
  moved,
}: {
  answer: CheckinAnswer;
  count: number;
  moved: number | null;
}) {
  const { t } = useT();
  const change = moved === null ? null : movedText(moved);
  return (
    <div className="rounded-lg bg-surface px-3 py-3">
      <dt className="text-xs text-muted">{t(ANSWER_WORDS[answer])}</dt>
      <dd className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums tracking-tight text-content">
          {count}
        </span>
        {change ? (
          <span className="text-xs tabular-nums text-faint">
            {change}
            <span className="sr-only"> {t('checkins.results.sinceLast')}</span>
          </span>
        ) : null}
      </dd>
    </div>
  );
}
