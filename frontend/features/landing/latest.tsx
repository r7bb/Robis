'use client';

import Link from 'next/link';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { AREA_TINT } from '../whats-new/timeline.ts';
import type { Area } from './changelog.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import LATEST_SHIPPED from './latest-shipped.json';
import { Reveal } from './motion.tsx';
import { shippedOn } from './shipped-on.ts';

type Shipped = { date: string; area: Area; title: string; brief: string; slug: string };

/**
 * The newest few things that shipped, straight from the changelog
 * (`latest-shipped.json`, written by `bun run docs:whats-new`), each a way
 * into its entry on What's new. Real dates and the changelog's own words:
 * the page shows the work going on rather than saying it does.
 */
export function Latest() {
  const latest = LATEST_SHIPPED as readonly Shipped[];
  return (
    <Chapter>
      <div className="grid gap-[clamp(2.5rem,5vw,4rem)]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <ChapterTitle aside="Straight from the changelog, newest first.">
            Shipped lately
          </ChapterTitle>
          <Link
            href="/whats-new"
            className="rounded-full border border-content/25 px-5 py-2.5 text-sm font-medium text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Everything that shipped
          </Link>
        </div>

        <ol className="grid gap-4 md:grid-cols-3">
          {latest.map((entry, index) => {
            const tint = TINT_CLASSES[AREA_TINT[entry.area]];
            return (
              <Reveal key={entry.slug} as="li" delay={index * 70}>
                <Link
                  href={`/whats-new#${entry.slug}`}
                  data-latest=""
                  className="group flex h-full flex-col gap-4 rounded-[1.5rem] border border-content/10 bg-raised p-[clamp(1.25rem,2vw,1.75rem)] transition-[border-color,translate] duration-[var(--quick)] ease-[var(--ease)] hover:-translate-y-0.5 hover:border-content/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  <span className="flex items-center gap-3 text-sm">
                    <span
                      data-tints="bright"
                      className={`rounded-full px-2.5 py-0.5 font-medium ${tint.block} ${tint.ink}`}
                    >
                      {entry.area}
                    </span>
                    <time dateTime={entry.date} className="text-muted">
                      {shippedOn(entry.date)}
                    </time>
                  </span>
                  <span className="text-lg font-semibold leading-snug tracking-[-0.01em] text-content">
                    {entry.title}
                  </span>
                  <span className="text-base leading-relaxed text-muted">{entry.brief}</span>
                  <span
                    aria-hidden="true"
                    className="mt-auto text-sm font-medium text-content/70 transition-colors group-hover:text-content"
                  >
                    Read how it was checked
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </Chapter>
  );
}
