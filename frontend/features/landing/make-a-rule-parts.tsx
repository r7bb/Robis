'use client';

import { ChatCircleTextIcon, CheckIcon, LightningIcon } from '@phosphor-icons/react';
import type { CSSProperties, ReactNode } from 'react';
import { markLetter, TINT_CLASSES, tintOf } from '../../lib/tints.ts';
import {
  PRIORITY_NAMES,
  STATUS_NAMES,
  TOY_COLUMNS,
  TOY_ISSUES,
  TOY_PEOPLE,
  type ToyIssue,
  type ToyOutcome,
} from './make-a-rule-model.ts';

/**
 * The toy's board, its cards and the list of what the rule did. Pure
 * display: `make-a-rule.tsx` holds the state and says which stage it is.
 */

export type Stage = 'empty' | 'filing' | 'done';

const SHOWN_PRIORITY: Record<ToyIssue['priority'], string> = {
  URGENT: 'bg-tint-coral text-tint-coral-ink',
  HIGH: 'bg-tint-amber text-tint-amber-ink',
  MEDIUM: 'border border-line text-muted',
  LOW: 'border border-line text-faint',
  NONE: 'border border-line text-faint',
};

const before = (id: string) => TOY_ISSUES.find((issue) => issue.id === id);

function Person({ id }: { id: string | null }) {
  const person = TOY_PEOPLE.find((p) => p.id === id);
  if (!person) {
    return (
      <span className="grid size-6 place-items-center rounded-full border border-dashed border-line">
        <span className="sr-only">Unassigned</span>
      </span>
    );
  }
  const tint = TINT_CLASSES[tintOf(person.id)];
  return (
    <span
      title={person.name}
      className={`grid size-6 place-items-center rounded-full text-[0.6875rem] font-semibold ${tint.block} ${tint.ink}`}
    >
      <span aria-hidden="true">{markLetter(person.name)}</span>
      <span className="sr-only">Assigned to {person.name}</span>
    </span>
  );
}

/** A value the rule just changed: remounted by its key, so it marks itself once. */
function Changed({ on, value, children }: { on: boolean; value: string; children: ReactNode }) {
  return on ? (
    <span key={value} data-rule-mark="" className="inline-flex">
      {children}
    </span>
  ) : (
    children
  );
}

function RuleCard({
  issue,
  outcome,
  stage,
  index,
}: {
  issue: ToyIssue;
  outcome: ToyOutcome | undefined;
  stage: Stage;
  index: number;
}) {
  const was = before(issue.id) ?? issue;
  const acted = stage === 'done' && outcome?.acted === true;
  const moved = acted && issue.status !== was.status;
  return (
    <li
      data-rule-card=""
      data-drop={stage === 'filing' ? '' : undefined}
      data-arrive={moved ? '' : undefined}
      data-acted={acted ? '' : undefined}
      style={{ '--i': index } as CSSProperties}
      className="rounded-2xl border border-line bg-raised p-3.5 shadow-[0_1px_0_rgb(0_0_0/0.04)] transition-shadow duration-300 ease-[var(--ease)] data-[acted]:shadow-[0_0_0_2px_rgb(var(--tint-lime-name)/0.9)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[0.6875rem] tracking-tight text-faint">{issue.key}</span>
        {acted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-tint-lime px-2 py-0.5 text-[0.6875rem] font-medium text-tint-lime-ink">
            <LightningIcon aria-hidden="true" weight="fill" className="size-3" />
            Rule
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-pretty text-sm font-medium leading-snug text-content">
        {issue.title}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Changed on={acted && issue.priority !== was.priority} value={issue.priority}>
          <span
            className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ${SHOWN_PRIORITY[issue.priority]}`}
          >
            {PRIORITY_NAMES[issue.priority]}
          </span>
        </Changed>
        {issue.labels.map((label) => (
          <span
            key={label}
            className="rounded-md bg-surface px-1.5 py-0.5 text-[0.6875rem] text-muted"
          >
            {label}
          </span>
        ))}
        <span className="ml-auto">
          <Changed on={acted && issue.assigneeId !== was.assigneeId} value={issue.assigneeId ?? ''}>
            <Person id={issue.assigneeId} />
          </Changed>
        </span>
      </div>
      {issue.comment ? (
        <p
          data-rule-mark=""
          className="mt-3 flex items-start gap-1.5 rounded-xl bg-tint-lime/40 px-2.5 py-2 text-xs leading-snug text-content"
        >
          <ChatCircleTextIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span className="line-clamp-2">
            <span className="sr-only">Comment: </span>
            {issue.comment}
          </span>
        </p>
      ) : null}
    </li>
  );
}

function Column({
  status,
  issues,
  outcomes,
  stage,
}: {
  status: ToyIssue['status'];
  issues: readonly ToyIssue[];
  outcomes: ReadonlyMap<string, ToyOutcome>;
  stage: Stage;
}) {
  const here = issues.filter((issue) => issue.status === status);
  return (
    <section
      aria-label={`${STATUS_NAMES[status]}, ${here.length} ${here.length === 1 ? 'issue' : 'issues'}`}
      className="flex min-w-0 flex-col rounded-[1.25rem] bg-surface p-2.5"
    >
      <h4 className="flex items-center justify-between px-1.5 pb-2.5 pt-1 text-[0.8125rem] font-medium text-content">
        {STATUS_NAMES[status]}
        <span className="tabular-nums text-faint" aria-hidden="true">
          {here.length}
        </span>
      </h4>
      {here.length > 0 ? (
        <ul className="grid gap-2">
          {here.map((issue) => (
            <RuleCard
              key={issue.id}
              issue={issue}
              outcome={outcomes.get(issue.key)}
              stage={stage}
              index={issues.indexOf(issue)}
            />
          ))}
        </ul>
      ) : (
        <p className="grid min-h-16 place-items-center rounded-2xl border border-dashed border-line px-3 text-center text-xs text-faint lg:min-h-28">
          {status === 'TODO' && stage === 'empty' ? 'Sample issues land here' : 'Nothing here'}
        </p>
      )}
    </section>
  );
}

export function RuleBoard({
  issues,
  outcomes,
  stage,
}: {
  issues: readonly ToyIssue[];
  outcomes: readonly ToyOutcome[];
  stage: Stage;
}) {
  const byKey = new Map(outcomes.map((outcome) => [outcome.key, outcome]));
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {TOY_COLUMNS.map((status) => (
        <Column key={status} status={status} issues={issues} outcomes={byKey} stage={stage} />
      ))}
    </div>
  );
}

/** What the rule did to each card, the ones it acted on first. */
export function RuleOutcomes({
  summary,
  outcomes,
}: {
  summary: string;
  outcomes: readonly ToyOutcome[];
}) {
  const ordered = [...outcomes.filter((o) => o.acted), ...outcomes.filter((o) => !o.acted)];
  return (
    <div>
      <p className="text-base font-medium text-content">{summary}</p>
      <ul className="mt-3 grid gap-2 text-sm text-muted md:grid-cols-2">
        {ordered.map((outcome) => (
          <li key={outcome.key} className="flex items-start gap-2.5">
            {outcome.acted ? (
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] bg-tint-lime text-tint-lime-ink">
                <CheckIcon aria-hidden="true" weight="bold" className="size-2.5" />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 rounded-[5px] border border-line"
              />
            )}
            <span className={outcome.acted ? 'text-content' : undefined}>{outcome.line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
