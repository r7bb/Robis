'use client';

import {
  ArrowClockwiseIcon,
  ArrowUpRightIcon,
  MoonStarsIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { type DemoFailure, ML_README, SANDBOX_HREF } from './demo-request.ts';

/**
 * What the two model demos on the landing page share: the example chips,
 * the panel for a try that came back without an answer, the skeleton
 * pieces and the note on what the model is.
 */

export const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-contrast transition-[background-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface aria-disabled:cursor-progress aria-disabled:opacity-70 motion-reduce:transition-none motion-reduce:active:translate-y-0';

export const FIELD_CLASS =
  'block w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-content outline-none transition-colors duration-[var(--micro)] placeholder:text-muted focus-visible:border-content/40 focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:transition-none';

/** Examples a visitor can put in the box with one click (or Enter on a focused chip). */
export function ExampleChips({
  examples,
  onPick,
  label,
  long = false,
}: {
  examples: readonly string[];
  onPick: (example: string) => void;
  label: string;
  /** Sentences rather than titles: stacked, and allowed to wrap. */
  long?: boolean;
}) {
  return (
    <div>
      <p className="text-sm text-muted">{label}</p>
      <ul className={`mt-2 flex gap-2 ${long ? 'flex-col' : 'flex-wrap'}`}>
        {examples.map((example) => (
          <li key={example} className="min-w-0 max-w-full">
            <button
              type="button"
              onClick={() => onPick(example)}
              className={`${CHIP} ${long ? 'w-full rounded-xl leading-snug' : 'max-w-full truncate rounded-full'}`}
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CHIP =
  'border border-line bg-raised px-3 py-1.5 text-left text-sm text-content/80 transition-colors duration-[var(--micro)] hover:border-content/40 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:transition-none';

/** A try that did not come back with an answer, and the way on from it. */
export function FailurePanel({ failure, onRetry }: { failure: DemoFailure; onRetry: () => void }) {
  const Icon = failure.kind === 'resting' ? MoonStarsIcon : WarningCircleIcon;
  return (
    <div className="flex flex-col items-start gap-4 rounded-2xl border border-line bg-raised p-6">
      <span
        aria-hidden="true"
        className="grid h-11 w-11 place-items-center rounded-xl bg-tint-lime text-tint-lime-ink"
      >
        <Icon className="h-6 w-6" weight="bold" />
      </span>
      <p className="max-w-[44ch] text-base font-medium text-content">{failure.message}</p>
      <div className="flex flex-wrap gap-3">
        {failure.kind === 'resting' ? (
          <Link href={SANDBOX_HREF} className={PRIMARY_BUTTON}>
            Open the sandbox
          </Link>
        ) : null}
        {failure.kind !== 'refused' ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-2.5 text-sm font-medium text-content transition-colors duration-[var(--micro)] hover:border-content/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:transition-none"
          >
            <ArrowClockwiseIcon aria-hidden="true" className="h-4 w-4" weight="bold" />
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** One grey block of a skeleton, shaped like what will arrive. */
export function Bone({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-md bg-content/10 motion-reduce:animate-none ${className}`}
    />
  );
}

/** The plain words under each demo: what it is, and where the figures are. */
export function ModelNote({ children }: { children: ReactNode }) {
  return (
    <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 text-sm leading-relaxed text-muted sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <p className="max-w-[70ch]">{children}</p>
      <a
        href={ML_README}
        target="_blank"
        rel="noreferrer"
        className="inline-flex shrink-0 items-center gap-1.5 rounded font-medium text-content underline decoration-content/30 underline-offset-4 transition-colors hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:transition-none"
      >
        How it was measured
        <ArrowUpRightIcon aria-hidden="true" className="h-4 w-4" weight="bold" />
        <span className="sr-only">(opens GitHub in a new tab)</span>
      </a>
    </div>
  );
}
