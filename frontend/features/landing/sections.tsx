'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import { REPO } from './repo.ts';

/**
 * The way out of the page: one dark band with the sentence the page has been
 * building to and the way in. Dark like the questions chapter, so the page
 * ends where the trouble was, with the answer.
 */
export function Closing({
  href,
  label,
  sectionRef,
  ctaRef,
}: {
  href: string;
  label: string;
  /** Lets the page tell when the band is under the header, to darken it. */
  sectionRef?: RefObject<HTMLElement | null>;
  /** The buttons, so the header can put its own away while these show. */
  ctaRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <section
      ref={sectionRef}
      aria-labelledby="closing-title"
      data-closing=""
      data-on-dark=""
      className="relative isolate overflow-hidden rounded-t-[2rem] bg-surface-deep px-[clamp(1rem,3vw,2.5rem)] py-[clamp(6rem,18vh,11rem)]"
    >
      <div className="mx-auto grid max-w-[1400px] justify-items-center text-center">
        <h2
          id="closing-title"
          className="max-w-[16ch] text-balance text-[clamp(2.6rem,6.4vw,6rem)] font-semibold leading-[0.96] tracking-[-0.05em] text-[rgb(250_250_248)]"
        >
          Spend the day on the work
        </h2>
        <p className="mt-6 max-w-[40ch] text-[clamp(1.05rem,1.4vw,1.25rem)] font-medium leading-snug text-[rgb(250_250_248/0.72)]">
          Robis keeps the rest in one place. Free, and the code is open to read.
        </p>
        <div ref={ctaRef} className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={href}
            data-press=""
            data-tints="bright"
            className="rounded-full bg-tint-lime px-7 py-3.5 text-base font-semibold text-tint-lime-ink transition-[filter] duration-[var(--micro)] ease-[var(--ease)] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface-deep"
          >
            {label}
          </Link>
          <a
            href={REPO}
            target="_blank"
            rel="noopener noreferrer"
            data-press=""
            className="rounded-full border border-[rgb(250_250_248/0.3)] px-7 py-3.5 text-base font-medium text-[rgb(250_250_248)] transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-[rgb(250_250_248/0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)]"
          >
            Source on GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
