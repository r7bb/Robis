'use client';

import { PLAN_PLATFORMS, type PlanDraft } from '@robis/shared';
import type { FormEvent } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { PLATFORM_LABELS } from './plan-words.ts';

type Platform = (typeof PLAN_PLATFORMS)[number];

/**
 * The second step: what the planner was unsure of, least sure first. Each
 * answer is optional; one left alone follows the planner's own lean.
 */
export function PlanQuestions({
  draft,
  answers,
  onAnswer,
  platform,
  onPlatform,
  busy,
  error,
  onBack,
  onRedraft,
}: {
  draft: PlanDraft;
  answers: Readonly<Record<string, boolean>>;
  onAnswer: (id: string, wanted: boolean) => void;
  platform: Platform | null;
  onPlatform: (platform: Platform) => void;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onRedraft: () => void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onRedraft();
  };
  return (
    <form onSubmit={submit} className="space-y-6">
      <p className="text-sm text-muted">
        A few things the planner was not sure of for the {draft.app}. Answer what you know; anything
        left follows its best guess.
      </p>
      <ol className="space-y-4">
        {draft.questions.map((question) =>
          question.id === 'platform' ? (
            <PlatformQuestion
              key={question.id}
              text={question.text}
              guess={draft.platform}
              platform={platform}
              onPlatform={onPlatform}
            />
          ) : (
            <YesNoQuestion
              key={question.id}
              id={question.id}
              text={question.text}
              answer={answers[question.id]}
              onAnswer={(wanted) => onAnswer(question.id, wanted)}
            />
          ),
        )}
      </ol>
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Drafting…' : 'Show the plan'}
        </Button>
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          Back
        </Button>
      </div>
    </form>
  );
}

const CHOICE =
  'rounded-md border border-line px-3 py-1.5 text-sm transition-colors hover:bg-raised aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

function YesNoQuestion({
  id,
  text,
  answer,
  onAnswer,
}: {
  id: string;
  text: string;
  answer: boolean | undefined;
  onAnswer: (wanted: boolean) => void;
}) {
  const label = `plan-question-${id}`;
  return (
    <li className="space-y-2">
      <p id={label} className="text-sm text-content">
        {text}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: two toggles answering one question */}
      <div role="group" aria-labelledby={label} className="flex gap-2">
        <button
          type="button"
          aria-pressed={answer === true}
          onClick={() => onAnswer(true)}
          className={CHOICE}
        >
          Yes
        </button>
        <button
          type="button"
          aria-pressed={answer === false}
          onClick={() => onAnswer(false)}
          className={CHOICE}
        >
          No
        </button>
      </div>
    </li>
  );
}

function PlatformQuestion({
  text,
  guess,
  platform,
  onPlatform,
}: {
  text: string;
  guess: Platform;
  platform: Platform | null;
  onPlatform: (platform: Platform) => void;
}) {
  return (
    <li>
      <fieldset className="space-y-2">
        <legend className="text-sm text-content">{text}</legend>
        <div className="flex flex-wrap gap-2">
          {PLAN_PLATFORMS.map((option) => (
            <label
              key={option}
              className={`${CHOICE} flex cursor-pointer items-center gap-2 has-[:checked]:border-accent has-[:checked]:bg-accent/10`}
            >
              <input
                type="radio"
                name="plan-platform"
                value={option}
                checked={(platform ?? guess) === option}
                onChange={() => onPlatform(option)}
                className="h-4 w-4 accent-accent"
              />
              {PLATFORM_LABELS[option]}
            </label>
          ))}
        </div>
      </fieldset>
    </li>
  );
}
