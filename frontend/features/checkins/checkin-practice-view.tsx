'use client';

import { CHECKIN_ANSWERS, type CheckinAnswer, mayAnswerCheckin, type Role } from '@robis/shared';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ANSWER_WORDS, AnswerChoice } from './answer-choice.tsx';
import {
  isPracticeDone,
  PRACTICE_SAMPLE_SIZE,
  type PracticeState,
  type PracticeTeammate,
  practiceAnswer,
  practiceTeammates,
  START_PRACTICE,
  sameAsYou,
} from './checkin-practice.ts';
import { useFinishPractice } from './use-checkins.ts';

const QUIET_LINK =
  'rounded-sm text-sm text-muted underline decoration-line underline-offset-4 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * Rater practice: three made-up teammates, one at a time. Pick an answer,
 * then see an example spread and what to look for. Nothing picked here is
 * sent; finishing keeps only that it was done. Skippable at any point, and
 * open again whenever someone wants another go.
 */
export function CheckinPracticeView({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const { t, locale } = useT();
  const mates = useMemo(() => practiceTeammates(locale), [locale]);
  const [run, setRun] = useState<PracticeState>(START_PRACTICE);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<CheckinAnswer | null>(null);
  const [revealed, setRevealed] = useState(false);
  const finish = useFinishPractice(workspaceId);
  const back = `/workspaces/${workspaceId}/checkins`;

  if (!mayAnswerCheckin(role)) {
    return <p className="text-sm text-muted">{t('checkins.notAllowed')}</p>;
  }
  if (finish.isSuccess) {
    return (
      <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        <p role="status" className="text-sm text-content">
          {t('checkins.practice.done')}
        </p>
        <Link href={back} className={`mt-3 inline-flex min-h-11 items-center ${QUIET_LINK}`}>
          {t('checkins.practice.back')}
        </Link>
      </div>
    );
  }

  const mate = mates[at]!;
  const last = at === mates.length - 1;
  const reveal = () => {
    if (!picked) return;
    setRun(practiceAnswer(run, mate.id, picked));
    setRevealed(true);
  };
  const next = () => {
    if (last) {
      if (isPracticeDone(run)) finish.mutate();
      return;
    }
    setAt(at + 1);
    setPicked(null);
    setRevealed(false);
  };

  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex justify-end">
        <Link href={back} className={`inline-flex min-h-11 items-center sm:min-h-0 ${QUIET_LINK}`}>
          {t('checkins.practice.skip')}
        </Link>
      </div>
      <PracticeCard
        // A new teammate starts a new card, so focus lands on its name.
        key={mate.id}
        mate={mate}
        step={t('checkins.practice.step', { at: at + 1, count: mates.length })}
        focusOnOpen={at > 0}
        picked={picked}
        onPick={setPicked}
        revealed={revealed}
      />
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <div aria-live="polite" className="text-sm text-danger-soft sm:mr-auto">
          {finish.error
            ? finish.error instanceof ApiError
              ? finish.error.message
              : t('checkins.practice.saveFailed')
            : null}
        </div>
        {revealed ? (
          <Button
            variant="primary"
            onClick={next}
            disabled={finish.isPending}
            className="min-h-11 sm:min-h-0"
          >
            {t(last ? 'checkins.practice.finish' : 'checkins.practice.next')}
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={reveal}
            disabled={!picked}
            className="min-h-11 sm:min-h-0"
          >
            {t('checkins.practice.check')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** One made-up teammate: who they are, your answer, and once picked, how others answered. */
function PracticeCard({
  mate,
  step,
  picked,
  onPick,
  revealed,
  focusOnOpen,
}: {
  mate: PracticeTeammate;
  step: string;
  focusOnOpen: boolean;
  picked: CheckinAnswer | null;
  onPick: (answer: CheckinAnswer) => void;
  revealed: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const spread = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnOpen) heading.current?.focus();
  }, [focusOnOpen]);
  useEffect(() => {
    if (revealed) spread.current?.focus();
  }, [revealed]);

  return (
    <section
      aria-labelledby={`${id}-name`}
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <p className="text-xs text-muted">{step}</p>
      <h2
        id={`${id}-name`}
        ref={heading}
        tabIndex={-1}
        className="mt-1 text-base font-semibold text-content outline-none"
      >
        {mate.name}
      </h2>
      <p className="mt-2 max-w-[65ch] text-pretty text-sm leading-relaxed text-content">
        {mate.about}
      </p>
      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-content">
          {t('checkins.practice.question', { name: mate.name })}
        </legend>
        <AnswerChoice
          value={picked}
          onChange={onPick}
          disabled={revealed}
          className="mt-3 sm:max-w-xs"
        />
      </fieldset>
      {revealed && picked ? (
        <div className="mt-6 border-t border-line/60 pt-5">
          <h3 ref={spread} tabIndex={-1} className="text-xs font-medium text-muted outline-none">
            {t('checkins.practice.sampleTitle')}
          </h3>
          <Spread sample={mate.sample} picked={picked} />
          <p className="mt-3 text-sm text-content">
            {t('checkins.practice.sameAsYou', {
              count: sameAsYou(mate.sample, picked),
              total: PRACTICE_SAMPLE_SIZE,
              answer: t(ANSWER_WORDS[picked]),
            })}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-faint">
            {t('checkins.practice.sampleNote', { count: PRACTICE_SAMPLE_SIZE })}
          </p>
          <h3 className="mt-5 text-xs font-medium text-muted">{t('checkins.practice.lookFor')}</h3>
          <p className="mt-1 max-w-[65ch] text-pretty text-sm leading-relaxed text-content">
            {mate.lookFor}
          </p>
        </div>
      ) : null}
    </section>
  );
}

/** The example spread as counts, each with a bar; your own answer marked. */
function Spread({ sample, picked }: { sample: PracticeTeammate['sample']; picked: CheckinAnswer }) {
  const { t } = useT();
  return (
    <dl className="mt-3 space-y-2">
      {CHECKIN_ANSWERS.map((answer) => {
        const count = sample[answer];
        const mine = answer === picked;
        return (
          <div key={answer} className="grid grid-cols-[5.5rem_1fr] items-center gap-3">
            <dt className={`text-xs ${mine ? 'font-medium text-content' : 'text-muted'}`}>
              {t(ANSWER_WORDS[answer])}
              {mine ? <span className="sr-only"> {t('checkins.practice.yours')}</span> : null}
            </dt>
            <dd className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="h-2 flex-1 overflow-hidden rounded-full bg-surface"
              >
                <span
                  className={`block h-full rounded-full ${mine ? 'bg-accent' : 'bg-line'}`}
                  style={{ width: `${(count / PRACTICE_SAMPLE_SIZE) * 100}%` }}
                />
              </span>
              <span className="w-6 text-right text-sm tabular-nums text-content">{count}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
