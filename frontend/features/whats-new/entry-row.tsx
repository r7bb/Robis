'use client';

import type { CSSProperties, ReactNode } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { entrySlug } from '../landing/whats-new-search.ts';
import type { Row } from './list-hooks.ts';
import { shortDate } from './shipping.ts';
import { AREA_TINT } from './timeline.ts';

/**
 * One entry: a heading whose button opens it, the way an accordion should
 * be built, so a screen reader can walk the list by heading and hear each
 * one's state. Closed, it shows its brief; open, the full story takes over.
 *
 * The motion lives in CSS (`[data-entry-*]` in globals.css): the panel
 * unfolds to its natural height and the icon morphs. A closed panel stays
 * in the DOM so it can animate, and is `inert` so nothing inside it takes
 * focus or is read out. The rail on the open entry's edge wears its area's
 * colour, and the first entry of each day marks the timeline beside the
 * dates (`whats-new.css`).
 */
export function EntryRow({
  entry,
  body,
  index,
  panelId,
  opensDay,
  fresh,
  expanded,
  onToggle,
}: {
  entry: Row;
  body: ReactNode;
  /** Its place in the list, for the entrance stagger. */
  index: number;
  panelId: string;
  /** The first entry of its day: the others leave the date to it. */
  opensDay: boolean;
  /** Added since this device last opened the page. */
  fresh: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const tint = AREA_TINT[entry.area];
  const style = {
    '--entry-index': index,
    '--accent-rail': `rgb(var(--tint-${tint}))`,
  } as CSSProperties;

  return (
    <li
      id={entrySlug(entry.title)}
      data-entry-row=""
      data-open={expanded}
      data-opens-day={opensDay ? '' : undefined}
      style={style}
      className="scroll-mt-28 border-b border-line last:border-b-0"
    >
      <h3>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="group flex w-full items-start gap-4 px-[clamp(1rem,2.5vw,1.75rem)] py-5 text-left transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-content/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
        >
          <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-5">
            {/* Printed once a day; the rest keep it for a screen reader. */}
            <time
              dateTime={entry.date}
              className={`block pt-1 font-mono text-xs tabular-nums text-faint ${opensDay ? '' : 'sr-only sm:not-sr-only sm:opacity-0'}`}
            >
              {shortDate(entry.date)}
            </time>
            <span className={`block ${opensDay ? 'mt-1.5 sm:mt-0' : ''}`}>
              <span
                className={`block text-pretty text-[1.0625rem] font-medium leading-snug tracking-[-0.01em] sm:text-lg ${expanded ? 'text-content' : 'text-content/90 group-hover:text-content'}`}
              >
                {entry.title}
              </span>
              {/* A preview for the eye. Hidden from the button's name, which a
                  screen reader would otherwise read in full as the heading;
                  the summary says the same and more once it is open. */}
              {expanded ? null : (
                <span
                  aria-hidden="true"
                  className="mt-1.5 line-clamp-2 block max-w-[68ch] text-sm leading-relaxed text-muted"
                >
                  {entry.brief}
                </span>
              )}
              <span className="mt-2.5 flex flex-wrap items-center gap-2 text-[0.6875rem] font-medium">
                <span
                  className={`rounded-full px-2 py-0.5 ${TINT_CLASSES[tint].block} ${TINT_CLASSES[tint].ink}`}
                >
                  {entry.area}
                </span>
                {entry.usable ? (
                  <span className="rounded-full border border-line px-2 py-px text-muted">
                    Ready to try
                  </span>
                ) : null}
                {fresh ? (
                  <span className="rounded-full bg-content px-2 py-0.5 text-surface">
                    New<span className="sr-only"> since your last visit</span>
                  </span>
                ) : null}
              </span>
            </span>
          </span>
          <span
            aria-hidden="true"
            data-entry-icon=""
            className={`mt-1.5 shrink-0 transition-colors duration-[var(--micro)] ${expanded ? 'text-content' : 'text-faint group-hover:text-muted'}`}
          />
        </button>
      </h3>

      <div id={panelId} data-entry-panel="" data-open={expanded} inert={!expanded}>
        <div>{body}</div>
      </div>
    </li>
  );
}
