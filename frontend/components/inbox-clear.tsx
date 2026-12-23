'use client';

import { CheckCircleIcon } from '@phosphor-icons/react';

/**
 * Priority with nothing left in it: a calm moment instead of one grey line.
 * A tick in the accent colour, "You're clear", and what lands here next.
 * It fades in once, and only where motion is welcome (`page-in` runs only
 * without reduced motion); nothing in it moves after that.
 */
export function InboxClear({ line }: { line: string }) {
  return (
    <div className="page-in flex flex-col items-center px-6 py-8 text-center">
      <CheckCircleIcon aria-hidden="true" weight="fill" className="size-9 text-accent" />
      <p className="mt-3 text-base font-semibold text-content">You're clear</p>
      <p className="mt-1 max-w-xs text-sm text-muted">{line}</p>
    </div>
  );
}
