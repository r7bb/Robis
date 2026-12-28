'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import type { TeamHealthSignals } from '../courses/courses-model.ts';
import { HealthSignals } from '../courses/team-health.tsx';
import { CHAPTER_FRAME } from '../landing/chapter-frame.ts';
import {
  COURSE_GUIDE,
  HERO,
  LIMITS,
  LIMITS_TITLE,
  PROOF_CHECK,
  PROOF_LEAD,
  PROOF_POINTS,
  PROOF_TITLE,
  SIGHT_LEAD,
  SIGHT_TITLE,
  TERM,
  TERM_TITLE,
  YOU_NEVER_SEE,
  YOU_SEE,
} from './for-courses-copy.ts';

/**
 * The page for course teams, section by section. Set in the landing's
 * language: Paper, Geist, the tint family for marks, one dark band to
 * finish (the page adds it). Nothing here moves by itself; the only
 * picture is the course page's own team signals, drawn by the component
 * the app uses, with example teams and said to be an example.
 */

const H2 =
  'text-balance text-[clamp(1.8rem,3.4vw,3rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-content';
const LEAD = 'max-w-[58ch] text-pretty text-base leading-relaxed text-muted';
const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/** Example teams for the picture: four signals each, as the course page shows them. */
const EXAMPLE_TEAMS: readonly { name: string; people: number; health: TeamHealthSignals }[] = [
  {
    name: 'Harbour',
    people: 5,
    health: {
      checkin: { state: 'answered', on: '2026-10-09' },
      charter: { state: 'agreed', on: '2026-09-18' },
      board: { state: 'moving', on: '2026-10-12' },
      decisions: { state: 'recent', on: '2026-10-08' },
    },
  },
  {
    name: 'Lantern',
    people: 4,
    health: {
      checkin: { state: 'missed', on: '2026-10-09' },
      charter: { state: 'agreed', on: '2026-09-21' },
      board: { state: 'quiet', on: '2026-09-30' },
      decisions: { state: 'quiet', on: '2026-09-24' },
    },
  },
  {
    name: 'Fieldwork',
    people: 5,
    health: {
      checkin: { state: 'answered', on: '2026-10-09' },
      charter: { state: 'not_agreed', on: '2026-10-02' },
      board: { state: 'moving', on: '2026-10-11' },
      decisions: { state: 'recent', on: '2026-10-10' },
    },
  },
];

export function Hero({ ctaRef }: { ctaRef?: RefObject<HTMLDivElement | null> }) {
  return (
    <section className={`${CHAPTER_FRAME} pb-[clamp(3rem,8vh,5rem)] pt-[clamp(3rem,9vh,6rem)]`}>
      <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <p className="text-base font-medium text-muted">For course teams</p>
          <h1 className="mt-4 max-w-[14ch] text-balance text-[clamp(2.6rem,5.6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-content">
            {HERO.title}
          </h1>
          <p className="mt-6 max-w-[44ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
            {HERO.lead}
          </p>
          <div ref={ctaRef} className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/try"
              data-press=""
              className={`rounded-full bg-accent px-6 py-3 font-semibold text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover ${FOCUS}`}
            >
              Try it first
            </Link>
            <a
              href={COURSE_GUIDE}
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded-full px-6 py-3 font-semibold text-content ring-1 ring-content/20 transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-content/[0.05] ${FOCUS}`}
            >
              {HERO.guide}
            </a>
          </div>
        </div>
        <CoursePicture />
      </div>
    </section>
  );
}

/** The course page's team list, as an instructor sees it, with example teams. */
function CoursePicture() {
  return (
    <figure className="rounded-[1.5rem] border border-line bg-raised p-3 lg:col-span-6">
      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <p className="text-sm font-semibold text-content">Teams</p>
        <ul className="mt-3 divide-y divide-line">
          {EXAMPLE_TEAMS.map((team) => (
            <li key={team.name} className="py-3">
              <p className="text-sm text-content">
                {team.name} <span className="text-muted">· {team.people} people</span>
              </p>
              <div className="mt-1.5">
                <HealthSignals health={team.health} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="px-2 pb-1 pt-3 text-sm text-muted">
        A course page with example teams. The team sees the same four signals about itself.
      </figcaption>
    </figure>
  );
}

export function Term() {
  return (
    <section aria-labelledby="term-title" className={`${CHAPTER_FRAME} py-[clamp(3rem,9vh,6rem)]`}>
      <h2 id="term-title" className={H2}>
        {TERM_TITLE}
      </h2>
      <ol className="mt-10 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
        {TERM.map((moment) => (
          <li key={moment.label} className="flex flex-col">
            <span
              aria-hidden="true"
              className={`h-1.5 w-12 rounded-full ${TINT_CLASSES[moment.tint].block}`}
            />
            <h3 className="mt-4 font-semibold tracking-[-0.01em] text-content">{moment.label}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{moment.line}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Sight() {
  return (
    <section
      aria-labelledby="sight-title"
      className={`${CHAPTER_FRAME} pb-[clamp(3rem,9vh,6rem)] pt-[clamp(1rem,3vh,2rem)]`}
    >
      <h2 id="sight-title" className={`${H2} max-w-[20ch]`}>
        {SIGHT_TITLE}
      </h2>
      <p className={`mt-4 ${LEAD}`}>{SIGHT_LEAD}</p>
      <div className="mt-10 grid gap-3 md:grid-cols-2">
        <div className={`rounded-[1.5rem] p-6 sm:p-8 ${TINT_CLASSES.lime.block}`}>
          <h3 className={`text-lg font-semibold ${TINT_CLASSES.lime.ink}`}>You see</h3>
          <ul className={`mt-4 space-y-3 ${TINT_CLASSES.lime.ink}`}>
            {YOU_SEE.map((line) => (
              <li key={line} className="leading-snug">
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[1.5rem] border border-line bg-raised p-6 sm:p-8">
          <h3 className="text-lg font-semibold text-content">You never see</h3>
          <ul className="mt-4 space-y-3 text-content">
            {YOU_NEVER_SEE.map((line) => (
              <li key={line} className="leading-snug">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Proof() {
  return (
    <section aria-labelledby="proof-title" className={`${CHAPTER_FRAME} py-[clamp(3rem,9vh,6rem)]`}>
      <div className="grid gap-10 border-t border-line pt-[clamp(2.5rem,6vh,4rem)] lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 id="proof-title" className={H2}>
            {PROOF_TITLE}
          </h2>
          <p className={`mt-4 ${LEAD}`}>{PROOF_LEAD}</p>
          <Link
            href={PROOF_CHECK.href}
            className={`mt-6 inline-block rounded font-semibold text-content underline decoration-content/30 underline-offset-4 hover:decoration-content ${FOCUS}`}
          >
            {PROOF_CHECK.label}
          </Link>
        </div>
        <dl className="grid gap-6 lg:col-span-5">
          {PROOF_POINTS.map((point) => (
            <div key={point.label}>
              <dt className="font-semibold text-content">{point.label}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{point.line}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function Limits() {
  return (
    <section
      aria-labelledby="limits-title"
      className={`${CHAPTER_FRAME} pb-[clamp(3rem,9vh,6rem)] pt-[clamp(1rem,3vh,2rem)]`}
    >
      <div className="rounded-[1.5rem] bg-surface-deep/[0.04] p-6 ring-1 ring-line sm:p-10">
        <h2 id="limits-title" className={H2}>
          {LIMITS_TITLE}
        </h2>
        <dl className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {LIMITS.map((limit) => (
            <div key={limit.label}>
              <dt className="font-semibold text-content">{limit.label}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{limit.line}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
