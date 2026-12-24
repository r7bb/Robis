'use client';

import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  CaretDownIcon,
  LightningIcon,
  PlayIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { TRIGGER_LABELS } from '../automations/rule-model.ts';
import { tryWithRuleHref } from '../sandbox/carried-rule.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { useLandingMotion } from './landing-motion.ts';
import {
  ACTION_VALUES,
  draftFor,
  FIELD_VALUES,
  firstTextOf,
  firstValueOf,
  runToyRule,
  TOY_ACTIONS,
  TOY_COMMENT,
  TOY_COMMENT_MAX,
  TOY_FIELDS,
  TOY_ISSUES,
  type ToyRun,
  toyRule,
  toySentence,
  toySummary,
} from './make-a-rule-model.ts';
import { RuleBoard, RuleOutcomes, type Stage } from './make-a-rule-parts.tsx';
import './make-a-rule.css';

/**
 * Make a rule: the landing's one look at automations, worked by the
 * visitor. They pick a condition and an action from the rules page's own
 * choices, file five sample issues, and watch the rule act on the ones it
 * matches. The matching is the server's own function; the board, the
 * issues and the people are samples, and nothing leaves the tab.
 */

/** The gap between one sample issue landing and the next, in ms (matches the CSS). */
const STAGGER_MS = 110;
/** How long one issue takes to land, then a beat before the rule acts. */
const LAND_MS = 420;
const BEAT_MS = 520;
const FILING_MS = TOY_ISSUES.length * STAGGER_MS + LAND_MS + BEAT_MS;

type Choice = Parameters<typeof draftFor>[0] & { text: string };

const START: Choice = {
  field: 'priority',
  value: 'URGENT',
  action: 'set_status',
  text: 'IN_PROGRESS',
};

const FIELD_CLASS =
  'block w-full appearance-none rounded-xl border border-line bg-surface py-2.5 pl-3.5 pr-9 text-[15px] font-medium text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:text-faint disabled:hover:border-line';

const BUTTON =
  'inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-raised aria-disabled:opacity-60';

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] text-muted">
        {label}
      </label>
      <div className="relative">
        {children}
        <CaretDownIcon
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint"
        />
      </div>
    </div>
  );
}

function Select({
  id,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={FIELD_CLASS}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** The rule's four choices, after a "When" that is fixed: the toy files issues. */
function RuleFields({
  choice,
  change,
}: {
  choice: Choice;
  change: (next: Partial<Choice>) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_repeat(4,minmax(0,1fr))]">
      <div className="min-w-0 sm:col-span-2 lg:col-span-1">
        <span className="mb-1.5 block text-[13px] text-muted">When</span>
        <span className="flex items-center gap-2.5 rounded-xl border border-transparent bg-content px-3.5 py-2.5 text-[15px] font-medium text-raised">
          <span className="grid size-5 place-items-center rounded-md bg-tint-lime text-tint-lime-ink">
            <LightningIcon aria-hidden="true" weight="fill" className="size-3" />
          </span>
          {TRIGGER_LABELS['issue.created']}
        </span>
      </div>
      <Field id={`${id}-field`} label="And its">
        <Select
          id={`${id}-field`}
          value={choice.field}
          options={TOY_FIELDS}
          onChange={(field) => {
            const next = field as Choice['field'];
            change({ field: next, value: firstValueOf(next) });
          }}
        />
      </Field>
      <Field id={`${id}-value`} label="Value">
        <Select
          id={`${id}-value`}
          value={choice.value}
          disabled={choice.field === ''}
          options={choice.field === '' ? [{ value: '', label: 'any' }] : FIELD_VALUES[choice.field]}
          onChange={(value) => change({ value })}
        />
      </Field>
      <Field id={`${id}-action`} label="Then">
        <Select
          id={`${id}-action`}
          value={choice.action}
          options={TOY_ACTIONS}
          onChange={(action) => {
            const next = action as Choice['action'];
            change({ action: next, text: firstTextOf(next) });
          }}
        />
      </Field>
      <ActionValue id={`${id}-text`} choice={choice} change={change} />
    </div>
  );
}

function ActionValue({
  id,
  choice,
  change,
}: {
  id: string;
  choice: Choice;
  change: (next: Partial<Choice>) => void;
}) {
  if (choice.action === 'comment') {
    return (
      <div className="min-w-0">
        <label htmlFor={id} className="mb-1.5 block text-[13px] text-muted">
          Saying
        </label>
        <input
          id={id}
          value={choice.text}
          maxLength={TOY_COMMENT_MAX}
          placeholder={TOY_COMMENT}
          onChange={(event) => change({ text: event.target.value })}
          className={`${FIELD_CLASS} pr-3.5 placeholder:text-faint`}
        />
      </div>
    );
  }
  return (
    <Field id={id} label="To">
      <Select
        id={id}
        value={choice.text}
        options={ACTION_VALUES[choice.action]}
        onChange={(text) => change({ text })}
      />
    </Field>
  );
}

/** The toy's state: the choices, the stage, and the run once filed. */
function useRuleToy() {
  const moving = useLandingMotion();
  const [choice, setChoice] = useState<Choice>(START);
  const [stage, setStage] = useState<Stage>('empty');
  const [run, setRun] = useState<ToyRun | null>(null);
  const [round, setRound] = useState(0);
  const [said, setSaid] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  // Nothing lands after the toy has left the page.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const draft = draftFor({
    ...choice,
    text: choice.action === 'comment' ? choice.text.trim() || TOY_COMMENT : choice.text,
  });

  /** A new rule clears the board: what it showed was the old rule's doing. */
  const change = (next: Partial<Choice>) => {
    stop();
    setChoice((current) => ({ ...current, ...next }));
    setStage('empty');
    setRun(null);
    setSaid('');
  };

  const file = () => {
    if (stage === 'filing') return;
    stop();
    const result = runToyRule(toyRule(draft), TOY_ISSUES);
    const report = [toySummary(result), ...result.outcomes.map((o) => o.line)].join(' ');
    setRun(result);
    setRound((r) => r + 1);
    if (!moving) {
      setStage('done');
      setSaid(report);
      return;
    }
    setStage('filing');
    setSaid(`Filing ${TOY_ISSUES.length} sample issues.`);
    timer.current = setTimeout(() => {
      setStage('done');
      setSaid(report);
    }, FILING_MS);
  };

  const clear = () => {
    change({});
    setSaid('The board is clear.');
  };

  return { choice, change, draft, stage, run, round, said, file, clear };
}

export function MakeARule() {
  const { choice, change, draft, stage, run, round, said, file, clear } = useRuleToy();
  // Clearing removes the button pressed, so focus goes back to filing.
  const fileButton = useRef<HTMLButtonElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    file();
  };
  const issues = stage === 'done' && run ? run.issues : stage === 'filing' ? TOY_ISSUES : [];

  return (
    <Chapter>
      <div>
        <ChapterTitle aside="A rule can act on an issue as it is filed: when the issue matches, the rule moves it, sets its priority, assigns it or comments on it. Build one from choices the rules page offers, file a few sample issues, and see which ones it touches.">
          Make a rule, then watch it work
        </ChapterTitle>

        <div className="mt-[clamp(2.5rem,7vh,4.5rem)] rounded-[1.75rem] border border-line bg-raised p-[clamp(1rem,2.5vw,2rem)]">
          <form onSubmit={submit} aria-labelledby="make-a-rule-yours">
            <h3 id="make-a-rule-yours" className="sr-only">
              Your rule
            </h3>
            <RuleFields choice={choice} change={change} />
            <div className="mt-6 flex flex-col gap-4 border-t border-line pt-5 lg:flex-row lg:items-center lg:justify-between">
              <p className="max-w-[60ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] font-medium leading-snug tracking-[-0.01em] text-content">
                {toySentence(draft)}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  ref={fileButton}
                  type="submit"
                  // Not `disabled`: that would drop keyboard focus mid-press.
                  aria-disabled={stage === 'filing'}
                  className={`${BUTTON} bg-accent text-accent-contrast hover:bg-accent-hover`}
                >
                  <PlayIcon aria-hidden="true" weight="fill" className="size-3.5" />
                  {stage === 'empty'
                    ? `File ${TOY_ISSUES.length} sample issues`
                    : 'File them again'}
                </button>
                {stage === 'empty' ? null : (
                  <button
                    type="button"
                    onClick={() => {
                      clear();
                      fileButton.current?.focus();
                    }}
                    className={`${BUTTON} border border-line text-content hover:border-content/50`}
                  >
                    <ArrowCounterClockwiseIcon aria-hidden="true" className="size-3.5" />
                    Clear the board
                  </button>
                )}
              </div>
            </div>
          </form>

          <h3 className="mb-3 mt-8 text-[13px] text-muted">Sample board</h3>
          <RuleBoard key={round} issues={issues} outcomes={run?.outcomes ?? []} stage={stage} />

          <div className="mt-6 min-h-[3rem]">
            {stage === 'done' && run ? (
              <>
                <RuleOutcomes summary={toySummary(run)} outcomes={run.outcomes} />
                <UseIt href={tryWithRuleHref(draft)} />
              </>
            ) : null}
            {/* Read out when issues are filed and when the rule has acted, not on every choice. */}
            <p className="sr-only" aria-live="polite">
              {said}
            </p>
          </div>
        </div>

        <p className="mt-8 max-w-[75ch] text-pretty text-sm leading-relaxed text-faint">
          This runs in your browser on five sample issues, and nothing is saved. Each issue is
          checked against your rule by the same function Robis uses on the server. Real rules are
          set up by a workspace&apos;s administrators, and can also run when an issue changes status
          or gets a label, tell its assignee or send a webhook.
        </p>
      </div>
    </Chapter>
  );
}

/** The way from the toy to a real board: a sandbox whose rules page opens with this rule. */
function UseIt({ href }: { href: string }) {
  return (
    <div className="mt-6 flex flex-col items-start gap-4 rounded-2xl bg-tint-lime px-5 py-5 text-tint-lime-ink sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-[52ch] text-sm leading-relaxed">
        Try it on a real board in a sandbox for a day: the rules page opens with this rule filled
        in, to see what it would have done over the demo board&apos;s last two weeks.
      </p>
      <Link
        href={href}
        className="group inline-flex shrink-0 items-center gap-2 rounded-full bg-tint-lime-ink px-5 py-2.5 text-sm font-medium text-tint-lime transition-transform duration-[var(--quick)] ease-[var(--ease)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        Use this rule
        <ArrowRightIcon
          aria-hidden="true"
          weight="bold"
          className="size-4 transition-transform duration-[var(--quick)] ease-[var(--ease)] group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}
