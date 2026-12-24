'use client';

import {
  ArrowRightIcon,
  ListChecksIcon,
  QuestionIcon,
  TreeStructureIcon,
} from '@phosphor-icons/react';
import { contracts, DEMO_DESCRIPTION_MAX, type PublicPlan } from '@robis/shared';
import Link from 'next/link';
import { type CSSProperties, type FormEvent, useCallback, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { dayRange } from '../plans/plan-words.ts';
import { tryWithPlanHref } from '../sandbox/carried-plan.ts';
import { CHAPTER_FRAME } from './chapter-frame.ts';
import {
  Bone,
  ExampleChips,
  FailurePanel,
  FIELD_CLASS,
  ModelNote,
  PRIMARY_BUTTON,
} from './model-demo-parts.tsx';
import {
  barPlace,
  criticalTitles,
  dayCount,
  descriptionProblem,
  EXAMPLE_DESCRIPTIONS,
  featureLine,
  finishLine,
  type PlanLane,
  type PublicTask,
  planAnnouncement,
  planLanes,
  waitTitles,
} from './plan-a-project-model.ts';
import { type DemoState, useDemoRequest } from './use-demo-request.ts';
import './model-demos.css';

const REFUSED = `The planner could not read that. Keep it to plain text of up to ${DEMO_DESCRIPTION_MAX} characters.`;
/** Waits named on a task before it says how many more. */
const WAITS_SHOWN = 2;

const ask = (description: string) => call(contracts['public.plan'], { body: { description } });

/**
 * Plan a project: a visitor describes a small app and the planner the app
 * uses drafts the work, through `POST /public/plan`. It shows the tasks
 * by kind of work on one shared span of days, what waits for what, the
 * longest chain, and the questions it would ask before trusting its own
 * guesses. Nobody is assigned and nothing is saved.
 */
export function PlanAProject() {
  const id = useId();
  const [description, setDescription] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // What the shown draft was made from, which the field may since have moved on from.
  const [drafted, setDrafted] = useState('');
  const { state, run, retry } = useDemoRequest(ask, REFUSED);

  const draft = useCallback(
    (value: string) => {
      const found = descriptionProblem(value);
      setProblem(found);
      if (found) return;
      setDrafted(value.trim());
      void run(value.trim());
    },
    [run],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (state.status !== 'loading') draft(description);
  };

  const pick = (example: string) => {
    setDescription(example);
    draft(example);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="bg-surface text-content">
      <div className={`${CHAPTER_FRAME} py-[clamp(4rem,11vh,7.5rem)]`}>
        <h2
          id={`${id}-title`}
          className="text-[clamp(2.25rem,4.6vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.04em]"
        >
          Plan a project
        </h2>
        <p className="mt-5 max-w-[52ch] text-pretty text-[clamp(1.02rem,1.3vw,1.2rem)] leading-relaxed text-muted">
          Describe a small app in a sentence or two. The planner Robis uses drafts the work: the
          tasks, what waits for what, the longest chain, and what it would ask you first.
        </p>

        <div className="mt-[clamp(2rem,6vh,3.5rem)] grid gap-8 lg:grid-cols-12 lg:gap-12">
          <form
            onSubmit={onSubmit}
            noValidate
            className="flex flex-col gap-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start"
          >
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-input`} className="text-sm font-medium text-content">
                What are you building?
              </label>
              <textarea
                id={`${id}-input`}
                value={description}
                rows={4}
                maxLength={DEMO_DESCRIPTION_MAX}
                placeholder="A booking site for a small yoga studio, with payments"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? `${id}-problem` : `${id}-help`}
                onChange={(event) => {
                  setDescription(event.target.value);
                  if (problem) setProblem(null);
                }}
                onKeyDown={(event) => {
                  // Cmd or Ctrl and Enter drafts, as in the app's own boxes.
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    if (state.status !== 'loading') draft(description);
                  }
                }}
                className={`${FIELD_CLASS} resize-y`}
              />
              <div className="flex items-start justify-between gap-4 text-sm">
                {problem ? (
                  <p id={`${id}-problem`} className="text-content">
                    {problem}
                  </p>
                ) : (
                  <p id={`${id}-help`} className="text-muted">
                    Nothing you write is saved. Ctrl or Cmd and Enter drafts.
                  </p>
                )}
                <span className="shrink-0 tabular-nums text-muted" aria-hidden="true">
                  {description.length}/{DEMO_DESCRIPTION_MAX}
                </span>
              </div>
            </div>
            <div>
              <button
                type="submit"
                aria-disabled={state.status === 'loading'}
                className={PRIMARY_BUTTON}
              >
                <ListChecksIcon aria-hidden="true" className="h-4 w-4" weight="bold" />
                {state.status === 'loading' ? 'Drafting' : 'Draft a plan'}
              </button>
            </div>
            <ExampleChips
              examples={EXAMPLE_DESCRIPTIONS}
              onPick={pick}
              label="Or start from one of these"
              long
            />
          </form>

          <div className="min-w-0 lg:col-span-8">
            <div aria-busy={state.status === 'loading'} className="min-h-[22rem]">
              <Result state={state} onRetry={retry} drafted={drafted} />
            </div>
            <p className="sr-only" aria-live="polite">
              {announce(state)}
            </p>
          </div>
        </div>

        <ModelNote>
          Advisory: a draft for a person to edit, not a schedule. A small model Robis trained
          itself, on generated descriptions, guesses the features and asks when it is unsure; a
          hand-written catalogue of building blocks and plain scheduling do the rest. On its own
          test set its first guess was not shown to beat keyword matching, and its questions do most
          of the work. Nothing is filed or saved.
        </ModelNote>
      </div>
    </section>
  );
}

function announce(state: DemoState<PublicPlan>): string {
  if (state.status === 'loading') return 'Drafting a plan.';
  if (state.status === 'failed') return state.failure.message;
  if (state.status === 'done') return planAnnouncement(state.answer);
  return '';
}

function Result({
  state,
  onRetry,
  drafted,
}: {
  state: DemoState<PublicPlan>;
  onRetry: () => void;
  drafted: string;
}) {
  if (state.status === 'loading') return <PlanSkeleton />;
  if (state.status === 'failed') return <FailurePanel failure={state.failure} onRetry={onRetry} />;
  if (state.status === 'idle') {
    return (
      <div className="flex h-full min-h-[22rem] flex-col items-start justify-center gap-4 rounded-2xl border border-dashed border-line p-6">
        <span
          aria-hidden="true"
          className="grid h-11 w-11 place-items-center rounded-xl bg-tint-lime text-tint-lime-ink"
        >
          <TreeStructureIcon className="h-6 w-6" weight="bold" />
        </span>
        <p className="max-w-[44ch] text-base text-muted">
          The draft shows here: every task on one span of days, grouped by the kind of work, with
          the longest chain marked.
        </p>
      </div>
    );
  }
  return <Draft plan={state.answer} drafted={drafted} />;
}

function Draft({ plan, drafted }: { plan: PublicPlan; drafted: string }) {
  const chain = criticalTitles(plan);
  return (
    <div className="flex flex-col gap-8">
      <div data-demo-rise="">
        <p className="text-lg font-semibold tracking-[-0.01em]">{featureLine(plan)}</p>
        <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-muted">
          {plan.tasks.length} tasks. {finishLine(plan)}
        </p>
      </div>

      {chain.length ? (
        <div data-demo-rise="" style={{ '--demo-index': 1 } as CSSProperties}>
          <h3 className="text-sm font-medium text-content">The longest chain</h3>
          <ol className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-2">
            {chain.map(({ key, title }, index) => (
              <li key={key} className="flex items-center gap-1.5">
                {index > 0 ? (
                  <ArrowRightIcon aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
                ) : null}
                <span className="rounded-full bg-tint-lime px-3 py-1 text-sm text-tint-lime-ink">
                  {title}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <Questions plan={plan} />

      <div
        data-demo-rise=""
        style={{ '--demo-index': 3 } as CSSProperties}
        className="grid gap-x-8 gap-y-8 md:grid-cols-2"
      >
        {planLanes(plan).map((lane) => (
          <Lane key={lane.role} lane={lane} plan={plan} />
        ))}
      </div>

      <BuildIt drafted={drafted} />
    </div>
  );
}

/** The way from a draft to a real board: a sandbox whose planner opens with this description. */
function BuildIt({ drafted }: { drafted: string }) {
  return (
    <div
      data-demo-rise=""
      style={{ '--demo-index': 4 } as CSSProperties}
      className="flex flex-col items-start gap-4 rounded-2xl bg-tint-lime px-5 py-5 text-tint-lime-ink sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="max-w-[46ch] text-sm leading-relaxed">
        Take it further in a sandbox for a day: the planner opens with this description, to assign
        the tasks, set a start day and put them on a board.
      </p>
      <Link
        href={tryWithPlanHref(drafted)}
        className="group inline-flex shrink-0 items-center gap-2 rounded-full bg-tint-lime-ink px-5 py-2.5 text-sm font-medium text-tint-lime transition-transform duration-[var(--quick)] ease-[var(--ease)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        Build it on a board
        <ArrowRightIcon
          aria-hidden="true"
          weight="bold"
          className="h-4 w-4 transition-transform duration-[var(--quick)] ease-[var(--ease)] group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}

function Questions({ plan }: { plan: PublicPlan }) {
  return (
    <div data-demo-rise="" style={{ '--demo-index': 2 } as CSSProperties}>
      <h3 className="text-sm font-medium text-content">What it would ask you first</h3>
      {plan.questions.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {plan.questions.map((question) => (
            <li key={question.id} className="flex items-start gap-2.5 text-base text-content">
              <QuestionIcon
                aria-hidden="true"
                className="mt-1 h-4 w-4 shrink-0 text-muted"
                weight="bold"
              />
              {question.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">
          Nothing: the description settled everything it checks. Its guesses can still be wrong.
        </p>
      )}
    </div>
  );
}

function Lane({ lane, plan }: { lane: PlanLane; plan: PublicPlan }) {
  return (
    <section aria-label={`${lane.label} tasks`} className="min-w-0">
      <h3 className="flex items-baseline justify-between gap-3 border-b border-line pb-2 text-sm">
        <span className="font-medium text-content">{lane.label}</span>
        <span className="text-muted">
          {lane.tasks.length} {lane.tasks.length === 1 ? 'task' : 'tasks'}
        </span>
      </h3>
      <ol className="mt-3 flex flex-col gap-4">
        {lane.tasks.map((task) => (
          <TaskRow key={task.key} task={task} plan={plan} />
        ))}
      </ol>
    </section>
  );
}

function TaskRow({ task, plan }: { task: PublicTask; plan: PublicPlan }) {
  const waits = waitTitles(plan, task);
  const place = barPlace(plan, task);
  const shown = waits.slice(0, WAITS_SHOWN);
  const more = waits.length - shown.length;
  return (
    <li className="min-w-0">
      <p className="break-words text-sm font-medium text-content">
        {task.title}
        {task.critical ? <span className="sr-only"> (on the longest chain)</span> : null}
      </p>
      <p className="mt-0.5 text-xs leading-relaxed text-muted">
        {dayRange(task.start, task.end)}, {dayCount(task.days)}
        {shown.length
          ? `. Waits for ${shown.join(', ')}${more ? ` and ${more} more` : ''}`
          : '. Can start at once'}
      </p>
      <span aria-hidden="true" className="relative mt-2 block h-1.5">
        <span
          data-demo-grow=""
          style={{ left: place.left, width: place.width }}
          className={`absolute inset-y-0 rounded-full ${task.critical ? 'bg-accent' : 'bg-content/25'}`}
        />
      </span>
    </li>
  );
}

function PlanSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Bone className="h-6 w-3/4" />
        <Bone className="h-4 w-1/2" />
      </div>
      <div className="flex flex-col gap-3">
        <Bone className="h-4 w-32" />
        <div className="flex flex-wrap gap-2">
          {['w-40', 'w-48', 'w-36', 'w-44'].map((width) => (
            <Bone key={width} className={`h-7 rounded-full ${width}`} />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Bone className="h-4 w-52" />
        <Bone className="h-5 w-2/3" />
      </div>
      <div className="grid gap-8 md:grid-cols-2">
        {[0, 1, 2, 3].map((lane) => (
          <div key={lane} className="flex flex-col gap-4">
            <Bone className="h-4 w-24" />
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex flex-col gap-1.5">
                <Bone className="h-4 w-4/5" />
                <Bone className="h-3 w-1/2" />
                <Bone className="h-1.5 w-1/3" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
