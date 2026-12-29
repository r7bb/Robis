'use client';

import { ArrowUpRightIcon } from '@phosphor-icons/react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { ChapterTitle } from '../landing/chapter.tsx';
import { Reveal } from '../landing/motion.tsx';
import { entrySlug } from '../landing/whats-new-search.ts';
import { RECORD_ANCHOR, RECORD_TILES, type RecordTile } from './record-copy.ts';

/**
 * A team on the record: decisions, contribution records, check ins with
 * the team charter, course mode with its observer, and organization mode
 * for a club or a student government, in five tiles set
 * as the newer parts are (`newer.tsx`). Each tile opens with a block of
 * its colour naming the part, then says what is kept and who sees it, a
 * line at a time, where to find it in the app, and a link to the What's
 * new entry with the detail and how it was checked.
 *
 * Tiles of two widths, swapped on the second row, and the last across the
 * whole row; one column on a phone.
 * They rise in as they come on screen (`Reveal`), and simply sit there
 * under reduced motion.
 */

/** How wide each tile is on a wide screen, in the order of `RECORD_TILES`. */
const SPANS = [
  'lg:col-span-7',
  'lg:col-span-5',
  'lg:col-span-5',
  'lg:col-span-7',
  'lg:col-span-12',
] as const;

const LINK =
  'rounded-sm underline decoration-content/25 underline-offset-[3px] transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content';

export function OnTheRecord() {
  return (
    <section
      id={RECORD_ANCHOR}
      className="mx-auto max-w-[1400px] scroll-mt-24 px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(4rem,10vh,7rem)]"
    >
      <ChapterTitle aside="For a team that works together for a course or a project, or a club that changes its officers every year: what each part keeps, who can see it, and what an instructor sees.">
        Decisions, courses and organizations
      </ChapterTitle>
      <ul
        aria-label="Decisions, contribution records, check ins, course mode and organization mode"
        className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-3 lg:grid-cols-12"
      >
        {RECORD_TILES.map((tile, index) => (
          <RecordTileItem
            key={tile.title}
            tile={tile}
            span={SPANS[index] ?? 'lg:col-span-6'}
            delay={(index % 2) * 80}
          />
        ))}
      </ul>
    </section>
  );
}

function RecordTileItem({ tile, span, delay }: { tile: RecordTile; span: string; delay: number }) {
  const tint = TINT_CLASSES[tile.tint];
  return (
    <Reveal
      as="li"
      delay={delay}
      className={`flex flex-col rounded-[1.5rem] border border-line bg-raised p-2 ${span}`}
    >
      <div className={`rounded-[1.1rem] px-5 pb-5 pt-6 ${tint.block} ${tint.ink}`}>
        <h3 className="text-[clamp(1.4rem,2.2vw,1.85rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
          {tile.title}
        </h3>
        <p className="mt-1.5 text-base leading-snug">{tile.lead}</p>
      </div>
      <dl className="grid flex-1 content-start gap-y-5 px-4 pb-2 pt-6">
        {tile.points.map((point) => (
          <div key={point.label}>
            <dt className="font-semibold tracking-[-0.01em] text-content">{point.label}</dt>
            <dd className="mt-1 max-w-[62ch] text-[0.95rem] leading-snug text-muted">
              {point.line}
            </dd>
          </div>
        ))}
      </dl>
      <p className="px-4 pb-5 pt-4 text-sm text-faint">
        In the app: {tile.where}.{' '}
        <a
          href={`/whats-new#${entrySlug(tile.entry)}`}
          className={`group inline-flex items-baseline gap-1 text-content ${LINK}`}
        >
          How it was checked
          <ArrowUpRightIcon
            aria-hidden="true"
            weight="bold"
            className="size-3 shrink-0 self-center text-muted transition-transform duration-[var(--micro)] ease-[var(--ease)] group-hover:-translate-y-px group-hover:translate-x-px"
          />
          <span className="sr-only">: {tile.title} on What’s new</span>
        </a>
      </p>
    </Reveal>
  );
}
