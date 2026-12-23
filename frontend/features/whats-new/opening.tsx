import { TINT_CLASSES } from '../../lib/tints.ts';
import type { Entry } from '../landing/changelog.ts';
import { CHAPTER_FRAME } from '../landing/chapter-frame.ts';
import { FEED_ENTRIES } from '../landing/whats-new-feed.ts';
import { entrySlug } from '../landing/whats-new-search.ts';
import { ShippedAgo } from './shipped-ago.tsx';
import { longDate } from './shipping.ts';
import { AREA_TINT } from './timeline.ts';

const FEED = '/whats-new/feed.xml';

/**
 * The top of What's new, on ledger paper: the title, how to follow along,
 * and the newest entry as the ledger's first line, its date set large in
 * a column of its area's colour, with how long ago it shipped. Its link
 * lands on the entry in the list, already open.
 */
export function WhatsNewOpening({ latest }: { latest: Entry }) {
  return (
    <section className="relative bg-surface">
      <div aria-hidden="true" data-wn-ledger="" />
      <div
        className={`${CHAPTER_FRAME} relative grid gap-10 pb-[clamp(3rem,8vh,5rem)] pt-[clamp(3rem,9vh,6.5rem)] lg:grid-cols-12 lg:items-end`}
      >
        <div className="lg:col-span-6">
          <h1 className="text-[clamp(3rem,7vw,6.5rem)] font-semibold leading-[0.95] tracking-[-0.05em] text-content">
            What’s new
          </h1>
          <p className="mt-6 max-w-[42ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
            Everything that has shipped, newest first: features, measurements, and the things tried
            and not adopted. Each entry says how it was checked.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <a
              href={FEED}
              data-press=""
              className="inline-flex items-center gap-2.5 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <FeedIcon />
              Follow in a feed reader
            </a>
            <p className="text-sm text-faint">An Atom feed of the newest {FEED_ENTRIES}.</p>
          </div>
        </div>

        <LatestCard entry={latest} />
      </div>
    </section>
  );
}

function LatestCard({ entry }: { entry: Entry }) {
  const tint = TINT_CLASSES[AREA_TINT[entry.area]];
  return (
    <article
      aria-labelledby="wn-latest"
      className="relative grid overflow-hidden rounded-[1.75rem] bg-raised shadow-[0_30px_70px_-44px_rgb(20_20_20/0.45)] ring-1 ring-line sm:grid-cols-[9.5rem_minmax(0,1fr)] lg:col-span-6"
    >
      {/* The date column: the day large, as a ledger is read down its dates. */}
      <div
        className={`flex items-baseline gap-3 px-6 py-5 sm:flex-col sm:items-start sm:gap-1 sm:py-8 ${tint.block} ${tint.ink}`}
      >
        <span
          aria-hidden="true"
          className="text-[clamp(2.75rem,5vw,4rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums"
        >
          {Number(entry.date.slice(8, 10))}
        </span>
        <time dateTime={entry.date} className="font-mono text-xs tabular-nums">
          {longDate(entry.date)}
        </time>
      </div>
      <div className="flex flex-col p-[clamp(1.5rem,3vw,2.25rem)]">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-muted">
          <span className="inline-flex items-center gap-2 text-content">
            <span aria-hidden="true" className={`size-2 rounded-full ${tint.block}`} />
            Latest
          </span>
          <ShippedAgo date={entry.date} />
        </p>
        <h2
          id="wn-latest"
          className="mt-5 text-balance text-[clamp(1.5rem,2.6vw,2.25rem)] font-semibold leading-[1.08] tracking-[-0.035em] text-content"
        >
          {entry.title}
        </h2>
        <p className="mt-4 max-w-[52ch] text-pretty text-[clamp(1rem,1.2vw,1.1rem)] leading-relaxed text-muted">
          {entry.brief}
        </p>
        <p className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-8 text-sm font-medium">
          <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">
            {entry.area}
          </span>
          <a
            href={`#${entrySlug(entry.title)}`}
            className="rounded text-content underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Read the whole entry<span className="sr-only">: {entry.title}</span>
          </a>
        </p>
      </div>
    </article>
  );
}

/** The feed mark: a dot and two arcs. Drawn here, since it is the only icon on the page. */
function FeedIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none">
      <circle cx="3.5" cy="12.5" r="1.5" fill="currentColor" />
      <path
        d="M2 7.5a6.5 6.5 0 0 1 6.5 6.5M2 2.5A11.5 11.5 0 0 1 13.5 14"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
