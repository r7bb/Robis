import type { Metadata } from 'next';
import {
  CHECKS,
  CHECKS_TITLE,
  GAPS,
  GAPS_TITLE,
  GROUPS,
  INTRO,
  REPORT,
} from '../../features/accessibility/accessibility-copy.ts';
import { CHAPTER_BG, CHAPTER_FRAME } from '../../features/landing/chapter-frame.ts';
import { canonical } from '../../lib/seo.ts';
import { ACCESSIBILITY_TITLE } from '../../lib/tab-title.ts';
import { TINT_CLASSES } from '../../lib/tints.ts';

export const metadata: Metadata = {
  title: ACCESSIBILITY_TITLE,
  description:
    'What Robis does for people who see, move and read in different ways, how it is checked, and what is still missing.',

  ...canonical('/accessibility'),
};

const H2 =
  'text-[clamp(1.5rem,2.6vw,2.25rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-content';
const SECTION = 'border-t border-line pt-[clamp(2rem,5vh,3rem)]';

/**
 * Accessibility, said plainly: what a person can set, how Robis works by
 * keyboard and with a screen reader, how it is checked on every change,
 * and what is not there yet. A record of what is built and measured,
 * never a claim of conformance (the words live in `accessibility-copy.ts`,
 * held to What's new by tests/accessibility-page.test.ts).
 *
 * Drawn on the server, set in the site's frame like Status: the title and
 * its lead, four groups marked with the tint family, then the checks, the
 * gaps, and where to report a problem.
 */
export default function AccessibilityPage() {
  return (
    <main className={CHAPTER_BG}>
      <div className={`${CHAPTER_FRAME} pb-[clamp(3rem,9vh,6rem)] pt-[clamp(3rem,8vh,6rem)]`}>
        <h1 className="text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-content">
          {INTRO.title}
        </h1>
        <p className="mt-6 max-w-[60ch] text-pretty text-[clamp(1.05rem,1.4vw,1.2rem)] leading-relaxed text-muted">
          {INTRO.lead}
        </p>

        <div className="mt-[clamp(2.5rem,7vh,4.5rem)] grid gap-x-10 gap-y-10 md:grid-cols-2">
          {GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={`group-${group.tint}`}>
              <span
                aria-hidden="true"
                className={`block h-1.5 w-12 rounded-full ${TINT_CLASSES[group.tint].block}`}
              />
              <h2 id={`group-${group.tint}`} className="mt-4 text-lg font-semibold text-content">
                {group.title}
              </h2>
              <ul className="mt-3 space-y-2.5 text-base leading-relaxed text-muted">
                {group.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-[clamp(3rem,8vh,5rem)] grid gap-12 lg:grid-cols-2">
          <section aria-labelledby="checks-title" className={SECTION}>
            <h2 id="checks-title" className={H2}>
              {CHECKS_TITLE}
            </h2>
            <ul className="mt-5 space-y-4 text-base leading-relaxed text-muted">
              {CHECKS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="gaps-title" className={SECTION}>
            <h2 id="gaps-title" className={H2}>
              {GAPS_TITLE}
            </h2>
            <ul className="mt-5 space-y-4 text-base leading-relaxed text-muted">
              {GAPS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </div>

        <section
          aria-labelledby="report-title"
          className="mt-[clamp(3rem,8vh,5rem)] rounded-[1.5rem] border border-line bg-raised p-6 sm:p-10"
        >
          <h2 id="report-title" className={H2}>
            {REPORT.title}
          </h2>
          <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted">{REPORT.lead}</p>
          <a
            href={REPORT.href}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-block rounded-full bg-accent px-6 py-3 font-semibold text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-raised"
          >
            {REPORT.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </section>
      </div>
    </main>
  );
}
