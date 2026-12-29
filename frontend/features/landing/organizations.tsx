'use client';

import Link from 'next/link';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { ORGANIZATIONS } from './story-copy.ts';

/**
 * A short, plain section for student organizations (O8): what organization
 * mode is for and the four things it turns on, as words only. No demo and
 * no figures: the fuller account is on How it works.
 */
export function Organizations() {
  return (
    <Chapter id="organizations">
      <ChapterTitle aside={ORGANIZATIONS.body}>{ORGANIZATIONS.title}</ChapterTitle>
      <ul className="mt-8 grid max-w-3xl gap-x-8 gap-y-3 sm:grid-cols-2">
        {ORGANIZATIONS.points.map((point) => (
          <li key={point} className="flex gap-3 text-base leading-relaxed text-content">
            <span
              aria-hidden="true"
              className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
            />
            {point}
          </li>
        ))}
      </ul>
      <Link
        href={ORGANIZATIONS.href}
        className="mt-8 inline-flex min-h-11 items-center rounded-md text-base font-medium text-content underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {ORGANIZATIONS.more}
      </Link>
    </Chapter>
  );
}
