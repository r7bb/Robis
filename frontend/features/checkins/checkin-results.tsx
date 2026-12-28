'use client';

import { CHECKIN_ANSWERS, type CheckinAnswer, type CheckinSelfView } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ANSWER_WORDS } from './answer-choice.tsx';
import { dayWords } from './checkin-answer.tsx';
import { movedText } from './checkin-model.ts';
import { useCheckinResults } from './use-checkins.ts';

/**
 * Your own results (D3): from the last round that is over, the counts of
 * yes, partly and no with the notes, never who gave which; fewer than three
 * ratings and only that teammates answered; how each count moved since
 * the round before; and your own answer about yourself beside them.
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
            <ShownCounts result={data.result} moved={data.moved} previous={data.previous} />
          ) : null}
          {data.self ? <SelfBeside self={data.self} shown={data.result.state === 'shown'} /> : null}
        </div>
      ) : null}
    </section>
  );
}

type Counts = Record<CheckinAnswer, number>;
type ShownResult = {
  state: 'shown';
  counts: Counts;
  notes: { answer: CheckinAnswer; note: string }[];
};

/** The counts from three ratings, how they moved, and the notes, never who gave which. */
function ShownCounts({
  result,
  moved,
  previous,
}: {
  result: ShownResult;
  moved: Counts | null;
  previous: { opensOn: string } | null;
}) {
  const { t, locale } = useT();
  return (
    <>
      <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {CHECKIN_ANSWERS.map((answer) => (
          <Count
            key={answer}
            answer={answer}
            count={result.counts[answer]}
            moved={moved ? moved[answer] : null}
          />
        ))}
      </dl>
      {previous ? (
        <p className="mt-3 text-xs text-faint">
          {t(movedWords(moved), { day: dayWords(previous.opensOn, locale) })}
        </p>
      ) : null}
      <h3 className="mt-6 text-xs font-medium text-muted">{t('checkins.results.notes')}</h3>
      {result.notes.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('checkins.results.noNotes')}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {result.notes.map((entry) => (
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
  );
}

const VERDICT_WORDS = {
  same: 'checkins.self.same',
  higher: 'checkins.self.higher',
  lower: 'checkins.self.lower',
} as const;

/**
 * Your own answer about yourself beside your teammates’ counts, and one
 * plain line on how they compare. Below the minimum, only your answer,
 * and that their counts show once enough have answered.
 */
function SelfBeside({ self, shown }: { self: CheckinSelfView; shown: boolean }) {
  const { t } = useT();
  return (
    <div className="mt-6 border-t border-line/60 pt-5">
      <h3 className="text-xs font-medium text-muted">{t('checkins.self.title')}</h3>
      {self.answer ? (
        <p className="mt-2 text-sm text-content">
          {t('checkins.self.yours')}{' '}
          <span className="font-medium">{t(ANSWER_WORDS[self.answer])}</span>
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted">{t('checkins.self.none')}</p>
      )}
      {self.verdict ? (
        <p className="mt-1 text-sm text-content">{t(VERDICT_WORDS[self.verdict])}</p>
      ) : null}
      {self.answer && !shown ? (
        <p className="mt-1 text-sm text-muted">{t('checkins.self.wait')}</p>
      ) : null}
      {self.answer ? (
        <p className="mt-2 max-w-[65ch] text-xs leading-relaxed text-faint">
          {t('checkins.self.rule')}
        </p>
      ) : null}
    </div>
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
