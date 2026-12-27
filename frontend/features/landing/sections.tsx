'use client';

import { ArrowUpRightIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import type { RefObject } from 'react';
import { figure, OPEN_FIGURES } from './open-figures.ts';
import { REPO } from './repo.ts';
import type { WaysIn } from './ways-in.ts';

/**
 * The way out of the page: one dark band with the sentence the page has been
 * building to and the ways in. Dark like the questions chapter, so the page
 * ends where the trouble was, with the answer.
 *
 * On the landing it also shows, in one short row, that Robis is built in
 * the open (`builtInTheOpen`): figures taken from the repository's own
 * documents (`open-figures.ts`) and the way to the code.
 */
export function Closing({
  ways,
  sectionRef,
  ctaRef,
  builtInTheOpen = false,
}: {
  ways: WaysIn;
  /** Lets the page tell when the band is under the header, to darken it. */
  sectionRef?: RefObject<HTMLElement | null>;
  /** The buttons, so the header can put its own away while these show. */
  ctaRef?: RefObject<HTMLDivElement | null>;
  /** Add the row of figures from the repository, and the link to it. */
  builtInTheOpen?: boolean;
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
            href={ways.main.href}
            data-press=""
            data-tints="bright"
            className="rounded-full bg-tint-lime px-7 py-3.5 text-base font-semibold text-tint-lime-ink transition-[filter] duration-[var(--micro)] ease-[var(--ease)] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface-deep"
          >
            {ways.main.label}
          </Link>
          {ways.second ? (
            <Link
              href={ways.second.href}
              data-press=""
              className="rounded-full border border-[rgb(250_250_248/0.3)] px-7 py-3.5 text-base font-medium text-[rgb(250_250_248)] transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-[rgb(250_250_248/0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)]"
            >
              {ways.second.label}
            </Link>
          ) : null}
        </div>

        {builtInTheOpen ? <OpenFigures /> : null}
      </div>
    </section>
  );
}

/**
 * Built in the open, in three figures and a link: how many tests run each
 * time the code changes, the failure drills that run with them, and how
 * long listing issues takes. Plain words under each; the detail is on How
 * it works and in the repository.
 */
function OpenFigures() {
  const items = [
    {
      value: `Over ${figure(OPEN_FIGURES.testsAtLeast)}`,
      label: 'tests run each time the code changes',
    },
    {
      value: String(OPEN_FIGURES.drills),
      label: 'failure drills break a part on purpose, each time too',
    },
    {
      value: `${OPEN_FIGURES.readMs} ms`,
      label: 'to list 25 issues, measured on one laptop',
    },
  ];

  return (
    <div
      data-open-band=""
      className="mt-[clamp(3.5rem,9vh,5.5rem)] w-full max-w-[60rem] border-t border-[rgb(250_250_248/0.14)] pt-8"
    >
      <h3 className="text-base font-semibold text-[rgb(250_250_248)]">Built in the open</h3>
      <ul className="mt-6 grid gap-6 sm:grid-cols-3">
        {items.map((item) => (
          <li key={item.label} className="grid justify-items-center gap-1">
            <span className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tabular-nums tracking-[-0.03em] text-[rgb(250_250_248)]">
              {item.value}
            </span>
            <span className="max-w-[24ch] text-balance text-sm leading-snug text-[rgb(250_250_248/0.72)]">
              {item.label}
            </span>
          </li>
        ))}
      </ul>
      <a
        href={REPO}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-8 inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-[rgb(250_250_248)] underline decoration-[rgb(250_250_248/0.4)] underline-offset-4 transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:decoration-[rgb(250_250_248)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)]"
      >
        See the code and how it is checked, on GitHub
        <ArrowUpRightIcon aria-hidden="true" size={14} weight="bold" />
      </a>
    </div>
  );
}
