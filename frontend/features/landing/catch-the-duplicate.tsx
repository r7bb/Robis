'use client';

import { ArrowRightIcon, CopyIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import {
  contracts,
  DEMO_TITLE_MAX,
  PUBLIC_SAMPLE_ISSUES,
  type PublicSimilarAnswer,
} from '@robis/shared';
import Link from 'next/link';
import { type CSSProperties, type FormEvent, useCallback, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { tryWithTitleHref } from '../sandbox/carried-issue.ts';
import {
  boardOf,
  EXAMPLE_TITLES,
  HOW_OFTEN_RIGHT,
  MODEL_NAMES,
  percentOf,
  sampleByBoard,
  scoreText,
  similarAnnouncement,
  titleProblem,
} from './catch-the-duplicate-model.ts';
import { CHAPTER_FRAME } from './chapter-frame.ts';
import {
  Bone,
  ExampleChips,
  FailurePanel,
  FIELD_CLASS,
  ModelNote,
  PRIMARY_BUTTON,
} from './model-demo-parts.tsx';
import { type DemoState, useDemoRequest } from './use-demo-request.ts';
import './model-demos.css';

const REFUSED = `Robis could not read that title. Keep it to one line of up to ${DEMO_TITLE_MAX} characters.`;

const ask = (title: string) => call(contracts['public.similar'], { body: { title } });

/**
 * Catch the duplicate: a visitor types an issue title and the real
 * duplicate finder checks it against a fixed sample of made-up issues,
 * through `POST /public/similar`. What comes back is what the composer
 * would show: at most three, each with its score, and the bar they had to
 * clear. Nothing typed here is saved.
 */
export function CatchTheDuplicate() {
  const id = useId();
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // What the shown result was checked for, which the field may since have moved on from.
  const [checked, setChecked] = useState('');
  const { state, run, retry } = useDemoRequest(ask, REFUSED);

  const check = useCallback(
    (value: string) => {
      const found = titleProblem(value);
      setProblem(found);
      if (found) return;
      setChecked(value.trim());
      void run(value.trim());
    },
    [run],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (state.status !== 'loading') check(title);
  };

  const pick = (example: string) => {
    setTitle(example);
    check(example);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="bg-surface text-content">
      <div className={`${CHAPTER_FRAME} py-[clamp(4rem,11vh,7.5rem)]`}>
        <h2
          id={`${id}-title`}
          className="text-[clamp(2.25rem,4.6vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.04em]"
        >
          Catch the duplicate
        </h2>
        <p className="mt-5 max-w-[52ch] text-pretty text-[clamp(1.02rem,1.3vw,1.2rem)] leading-relaxed text-muted">
          Write an issue title. The same duplicate finder the issue composer uses checks it against{' '}
          {PUBLIC_SAMPLE_ISSUES.length} made-up issues and shows any it might repeat.
        </p>

        <div className="mt-[clamp(2rem,6vh,3.5rem)] grid gap-8 lg:grid-cols-12 lg:gap-12">
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 lg:col-span-5">
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-input`} className="text-sm font-medium text-content">
                An issue title
              </label>
              <input
                id={`${id}-input`}
                type="text"
                value={title}
                maxLength={DEMO_TITLE_MAX}
                autoComplete="off"
                spellCheck
                placeholder="Login page shows a blank screen"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? `${id}-problem` : `${id}-help`}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (problem) setProblem(null);
                }}
                className={FIELD_CLASS}
              />
              <div className="flex items-start justify-between gap-4 text-sm">
                {problem ? (
                  <p id={`${id}-problem`} className="text-content">
                    {problem}
                  </p>
                ) : (
                  <p id={`${id}-help`} className="text-muted">
                    One line. Nothing you type is saved.
                  </p>
                )}
                <span className="shrink-0 tabular-nums text-muted" aria-hidden="true">
                  {title.length}/{DEMO_TITLE_MAX}
                </span>
              </div>
            </div>
            <div>
              <button
                type="submit"
                aria-disabled={state.status === 'loading'}
                className={PRIMARY_BUTTON}
              >
                <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4" weight="bold" />
                {state.status === 'loading' ? 'Checking' : 'Check for duplicates'}
              </button>
            </div>
            <ExampleChips examples={EXAMPLE_TITLES} onPick={pick} label="Or try one of these" />
          </form>

          <div className="lg:col-span-7">
            <div aria-busy={state.status === 'loading'} className="min-h-[18rem]">
              <Result state={state} onRetry={retry} />
            </div>
            <p className="sr-only" aria-live="polite">
              {announce(state)}
            </p>
            <Sample matched={state.status === 'done' ? state.answer : null} />
            {state.status === 'done' ? <FileIt title={checked} /> : null}
          </div>
        </div>

        <ModelNote>
          Advisory, like every hint in Robis: it suggests, and a person decides. The model is small
          and runs on Robis's own server: a sentence model (MiniLM) where it is installed, word
          matching (TF-IDF) where it is not. The sample is made up, and your title goes to the model
          and nowhere else.
        </ModelNote>
      </div>
    </section>
  );
}

function announce(state: DemoState<PublicSimilarAnswer>): string {
  if (state.status === 'loading') return 'Checking the sample.';
  if (state.status === 'failed') return state.failure.message;
  if (state.status === 'done') return similarAnnouncement(state.answer);
  return '';
}

function Result({
  state,
  onRetry,
}: {
  state: DemoState<PublicSimilarAnswer>;
  onRetry: () => void;
}) {
  if (state.status === 'loading') return <ResultSkeleton />;
  if (state.status === 'failed') return <FailurePanel failure={state.failure} onRetry={onRetry} />;
  if (state.status === 'idle') {
    return (
      <div className="flex h-full min-h-[18rem] flex-col items-start justify-center gap-4 rounded-2xl border border-dashed border-line p-6">
        <span
          aria-hidden="true"
          className="grid h-11 w-11 place-items-center rounded-xl bg-tint-lime text-tint-lime-ink"
        >
          <CopyIcon className="h-6 w-6" weight="bold" />
        </span>
        <p className="max-w-[40ch] text-base text-muted">
          Possible duplicates show here, each with its score and the bar it had to clear.
        </p>
      </div>
    );
  }
  return <Matches answer={state.answer} />;
}

function Matches({ answer }: { answer: PublicSimilarAnswer }) {
  const bar = scoreText(answer.threshold);
  return (
    <div className="flex flex-col gap-5">
      <div data-demo-rise="" className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-semibold tracking-[-0.01em]">
          {answer.similar.length === 0
            ? 'Nothing in the sample looks like that'
            : answer.similar.length === 1
              ? '1 possible duplicate'
              : `${answer.similar.length} possible duplicates`}
        </p>
        <p className="text-sm text-muted">Shown at a score of {bar} or more</p>
      </div>

      {answer.similar.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {answer.similar.map((match, index) => (
            <li
              key={match.id}
              data-demo-rise=""
              style={{ '--demo-index': index + 1 } as CSSProperties}
              className="grid gap-3 rounded-2xl border border-line bg-raised p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
            >
              <div className="min-w-0">
                <p className="break-words font-medium text-content">{match.title}</p>
                <p className="mt-0.5 text-sm text-muted">{boardOf(match.id)}</p>
              </div>
              <ScoreLine score={match.score} threshold={answer.threshold} index={index + 1} />
            </li>
          ))}
        </ol>
      ) : (
        <p data-demo-rise="" className="max-w-[52ch] text-base text-muted">
          No sample issue scored {bar} or more, so the composer would stay quiet. Most titles are
          not duplicates of anything.
        </p>
      )}

      <p data-demo-rise="" className="max-w-[60ch] text-sm leading-relaxed text-muted">
        Checked by {MODEL_NAMES[answer.model]}. {HOW_OFTEN_RIGHT[answer.model]}
      </p>
    </div>
  );
}

/** The score as a number, and a line from zero with the bar marked on it. */
function ScoreLine({
  score,
  threshold,
  index,
}: {
  score: number;
  threshold: number;
  index: number;
}) {
  return (
    <div className="flex items-center gap-3 sm:w-48">
      <span className="relative block h-3 flex-1" aria-hidden="true">
        <span
          data-demo-grow=""
          style={{ width: percentOf(score), '--demo-index': index } as CSSProperties}
          className="absolute inset-y-[3px] left-0 rounded-full bg-accent"
        />
        <span
          style={{ left: percentOf(threshold) }}
          className="absolute inset-y-0 w-px bg-content/60"
          title={`Bar: ${scoreText(threshold)}`}
        />
      </span>
      <span className="w-12 text-right text-lg font-semibold tabular-nums">
        <span className="sr-only">Score </span>
        {scoreText(score)}
      </span>
    </div>
  );
}

function ResultSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <Bone className="h-6 w-48" />
        <Bone className="h-4 w-36" />
      </div>
      <ol className="flex flex-col gap-3">
        {[0, 1, 2].map((row) => (
          <li
            key={row}
            className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
          >
            <div className="flex flex-col gap-2">
              <Bone className="h-5 w-3/4" />
              <Bone className="h-4 w-28" />
            </div>
            <Bone className="h-4 sm:w-48" />
          </li>
        ))}
      </ol>
      <Bone className="h-4 w-2/3" />
    </div>
  );
}

/** What the finder searches, board by board, with the matches marked. */
function Sample({ matched }: { matched: PublicSimilarAnswer | null }) {
  const found = new Set(matched?.similar.map((m) => m.id) ?? []);
  return (
    <details className="group mt-6 rounded-2xl border border-line">
      <summary className="cursor-pointer list-none rounded-2xl px-5 py-4 text-sm font-medium text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [&::-webkit-details-marker]:hidden">
        <span className="underline decoration-content/30 underline-offset-4 group-open:no-underline">
          The {PUBLIC_SAMPLE_ISSUES.length} sample issues it searches
        </span>
      </summary>
      <div className="grid gap-6 px-5 pb-5 sm:grid-cols-2">
        {sampleByBoard().map(({ board, issues }) => (
          <div key={board}>
            <p className="text-sm text-muted">{board}</p>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm">
              {issues.map((issue) => (
                <li key={issue.id}>
                  {found.has(issue.id) ? (
                    <mark className="rounded bg-tint-lime px-1 text-tint-lime-ink">
                      {issue.title}
                      <span className="sr-only"> (matched)</span>
                    </mark>
                  ) : (
                    <span className="text-content/80">{issue.title}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

/** The way from the sample to a real board: a sandbox whose new issue field starts with this title. */
function FileIt({ title }: { title: string }) {
  return (
    <div className="mt-8 flex flex-col items-start gap-4 rounded-2xl bg-tint-lime px-5 py-5 text-tint-lime-ink sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-[50ch] text-sm leading-relaxed">
        Try it where it runs, in a sandbox for a day: the board opens with this title in the new
        issue field, and the same model checks it against the demo board&apos;s own issues.
      </p>
      <Link
        href={tryWithTitleHref(title)}
        className="group inline-flex shrink-0 items-center gap-2 rounded-full bg-tint-lime-ink px-5 py-2.5 text-sm font-medium text-tint-lime transition-transform duration-[var(--quick)] ease-[var(--ease)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        File it on a board
        <ArrowRightIcon
          aria-hidden="true"
          weight="bold"
          className="h-4 w-4 transition-transform duration-[var(--quick)] ease-[var(--ease)] group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}
