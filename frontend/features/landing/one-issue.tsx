import type { CSSProperties, ReactNode } from 'react';
import { CHAPTERS } from './one-issue-chapters.ts';
import './one-issue.css';

/**
 * One issue, start to finish: the landing page's through-line.
 *
 * The page used to be ten chapters on the same black, each with its own
 * idea and a hairline between them, so nothing carried a reader from one to
 * the next. Now the middle of the page follows a single card. It is filed,
 * gathers its answers, survives the network dropping, gets its fix written
 * by two people at once and lands in Done, and each of those is a chapter
 * that changes the same card rather than starting a new subject. The bright
 * slab behind it takes a new colour from the colour family at each step,
 * so the page moves through colour while the card stays put.
 *
 * Every state is something the app does today: history on the card, due
 * reminders, blocked by, the offline queue, two people typing in one
 * document, and the board updating for everyone.
 *
 * The motion is CSS scroll-driven animation (`one-issue.css`): one view
 * timeline on the section, a pinned stage, and each change keyed to a
 * stretch of it. No script runs while the page scrolls. Without support, on
 * a short or narrow screen, or with reduced motion, the chapters are a list
 * and the card shows how it ends.
 */

/** What the two of them write, a word at a time as the fourth chapter plays. */
const FIX = 'Retry the payment once, with the same key, so a slow network cannot charge twice.';

/** The card's status at each step; only the last shows without motion. */
const STATUSES = ['Todo', 'In progress', 'In review', 'Done'] as const;

export function OneIssue() {
  return (
    <section data-journey="" aria-labelledby="journey-title" className="bg-surface-deep">
      <div
        data-journey-stage=""
        className="mx-auto w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]"
      >
        <div className="grid gap-[clamp(2rem,4vw,4rem)] lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <h2
              id="journey-title"
              className="text-sm font-medium tracking-[-0.01em] text-accent-soft"
            >
              One issue, start to finish
            </h2>

            <ol data-journey-chapters="" className="mt-6">
              {CHAPTERS.map((chapter, index) => (
                <li
                  key={chapter.title}
                  data-journey-chapter=""
                  data-first={index === 0 ? '' : undefined}
                  data-last={index === CHAPTERS.length - 1 ? '' : undefined}
                  style={{ '--i': index } as CSSProperties}
                >
                  <h3 className="text-balance text-[clamp(2rem,3.6vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.04em] text-content">
                    {chapter.title}
                  </h3>
                  <p className="mt-4 max-w-[36ch] text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
                    {chapter.body}
                  </p>
                </li>
              ))}
            </ol>

            {/* How far along: one dot per chapter, in its colour. */}
            <ol aria-hidden="true" data-journey-dots="" data-tints="bright">
              {CHAPTERS.map((chapter, index) => (
                <li
                  key={chapter.title}
                  data-journey-dot=""
                  style={
                    {
                      '--i': index,
                      '--dot': `rgb(var(--tint-${chapter.tint}))`,
                    } as CSSProperties
                  }
                />
              ))}
            </ol>
          </div>

          <div className="lg:col-span-7">
            <Slab />
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * The bright slab and the card on it. A picture of the card, so it is
 * hidden from screen readers: the chapters say everything it shows.
 */
function Slab() {
  return (
    <div data-journey-slab="" data-tints="bright" aria-hidden="true">
      <div data-journey-card="" className="bg-raised text-content">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-muted">ROB-42</span>
          <span data-journey-statuses="">
            {STATUSES.map((status, index) => (
              <span
                key={status}
                data-journey-status=""
                data-final={index === STATUSES.length - 1 ? '' : undefined}
                style={{ '--s': index } as CSSProperties}
                className={
                  index === STATUSES.length - 1
                    ? 'bg-tint-sage text-tint-sage-ink'
                    : 'bg-surface text-muted'
                }
              >
                {status}
              </span>
            ))}
          </span>
        </div>

        <p className="mt-3 text-[clamp(1.15rem,1.7vw,1.5rem)] font-semibold leading-snug tracking-[-0.02em]">
          Checkout times out on slow networks
        </p>

        <dl data-journey-fields="" className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Field label="Assignee">
            <span className="grid size-5 place-items-center rounded-full bg-tint-coral text-[10px] font-semibold text-tint-coral-ink">
              A
            </span>
            Asha
          </Field>
          <Field label="Due">Friday, reminder on</Field>
          <Field label="Blocked by">
            <span data-journey-blocker="">ROB-38</span>
          </Field>
          <Field label="Last moved">
            <span data-journey-moved="">
              <span data-journey-moved-by="">Tom, 10:42</span>
              <span data-journey-moved-by="" data-final="">
                Asha, just now
              </span>
            </span>
          </Field>
        </dl>

        <div data-journey-sync="" className="mt-5 text-xs">
          <span data-journey-offline="" className="text-muted">
            <span className="size-1.5 rounded-full bg-amber-300" />
            Offline, 2 changes waiting
          </span>
          <span data-journey-saved="" className="text-muted">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Back online, every change saved
          </span>
        </div>

        <div data-journey-doc="" className="mt-5 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-muted">The fix, in a document</p>
            <span className="flex gap-1.5 text-[10px] font-semibold">
              <span className="rounded-full bg-tint-coral px-2 py-0.5 text-tint-coral-ink">
                Asha
              </span>
              <span className="rounded-full bg-tint-lilac px-2 py-0.5 text-tint-lilac-ink">
                Tom
              </span>
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed">
            {FIX.split(' ').map((word, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence; the same word may appear twice.
              <span key={index} data-journey-word="" style={{ '--w': index } as CSSProperties}>
                {word}{' '}
              </span>
            ))}
          </p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="mt-1 flex items-center gap-2 text-content">{children}</dd>
    </div>
  );
}
