'use client';

import { type ReactNode, useId, useState } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { copyEntryLink } from '../whats-new/copy-link.ts';
import { EntryRow } from '../whats-new/entry-row.tsx';
import { type Row, useFreshSinceLastVisit, useListAddress } from '../whats-new/list-hooks.ts';
import { MonthRail } from '../whats-new/month-rail.tsx';
import { AREA_TINT, groupByMonth, monthAnchor, opensDay } from '../whats-new/timeline.ts';
import type { Area } from './changelog.ts';
import { matchesSearch } from './whats-new-search.ts';

type Shown = { row: Row; at: number };

const dateOf = ({ row }: Shown) => row.date;

/**
 * The changelog's list, by month: filter by area, search, jump to a month,
 * and open an entry to see the evidence behind it. The entries' bodies are
 * rendered on the server (`whats-new.tsx`) and passed in, so the changelog
 * is not part of the page's JavaScript.
 *
 * The address holds the search, the area and the open entry (`#its-title`),
 * so any of them can be shared and opens as it was (`list-hooks.ts`).
 */
export function WhatsNewList({
  rows,
  areas,
  bodies,
}: {
  rows: readonly Row[];
  areas: readonly Area[];
  /** Each row's opened body, in the same order as `rows`. */
  bodies: readonly ReactNode[];
}) {
  const [area, setArea] = useState<Area | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(rows[0]?.title ?? null);
  useListAddress(rows, areas, { query, area, open }, { setQuery, setArea, setOpen });
  const fresh = useFreshSinceLastVisit(rows);
  const baseId = useId();

  // The search narrows every area alike; the counts say what each holds of it.
  const found = rows.map((row, at) => ({ row, at })).filter(({ row }) => matchesSearch(row, query));
  const shown = found.filter(({ row }) => !area || row.area === area);
  const months = groupByMonth(shown, dateOf);
  const countFor = (candidate: Area | null) =>
    candidate ? found.filter(({ row }) => row.area === candidate).length : found.length;
  // Each row's place in the whole list, for the entrance stagger.
  const place = new Map(shown.map(({ row }, index) => [row.title, index]));

  return (
    <div className="grid gap-[clamp(2.5rem,4vw,4rem)] lg:grid-cols-12">
      <div className="lg:col-span-3">
        <div className="space-y-8 lg:sticky lg:top-28 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:pb-4">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-3 text-sm text-muted">Show</legend>
            {[null, ...areas].map((candidate) => (
              <FilterChip
                key={candidate ?? 'all'}
                label={candidate ?? 'Everything'}
                area={candidate}
                count={countFor(candidate)}
                selected={area === candidate}
                onSelect={() => setArea(candidate)}
              />
            ))}
          </fieldset>

          <div>
            {/* A label you can see: a placeholder disappears as soon as you type. */}
            <label htmlFor={`${baseId}-search`} className="block text-sm text-muted">
              Search what’s new
            </label>
            <input
              id={`${baseId}-search`}
              type="search"
              name="q"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Try “calendar” or “offline”"
              className="mt-2 w-full rounded-full border border-line bg-raised px-4 py-2 text-sm text-content placeholder:text-faint focus-visible:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            />
            <p aria-live="polite" className="sr-only">
              {query.trim() ? `${shown.length} found` : ''}
            </p>
            <p data-copy-said="" aria-live="polite" className="sr-only" />
          </div>

          {/* Keyed like the list, so it watches the sections a filter change remounts. */}
          <MonthRail
            key={area ?? 'all'}
            months={months.map((month) => ({
              key: month.key,
              label: month.label,
              count: month.items.length,
            }))}
          />
        </div>
      </div>

      {/* Keyed by the filter, so a change re-runs the staggered entrance
          rather than swapping rows in place. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the clicks it catches are its entries' own Copy link buttons, which a keyboard presses as buttons */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
      <div key={area ?? 'all'} onClick={copyEntryLink} className="space-y-14 lg:col-span-9">
        {months.map((month) => (
          <section
            key={month.key}
            id={monthAnchor(month.key)}
            aria-labelledby={`${baseId}-${month.key}`}
            className="scroll-mt-28"
          >
            {/* Held under the header while its month scrolls past, as a ledger heads each page.
                Solid, not blurred: a blur behind a held heading is redrawn on every frame of
                the scroll, and on a phone that was most of the page's frame time. */}
            <div className="sticky top-[4.25rem] z-10 -mx-1 flex items-baseline justify-between gap-4 border-b-2 border-content bg-surface px-2 pb-3 pt-5">
              <h2
                id={`${baseId}-${month.key}`}
                data-wn-month-title=""
                className="text-[clamp(1.6rem,3vw,2.5rem)] font-semibold leading-none tracking-[-0.045em] text-content"
              >
                {month.label}
              </h2>
              <p className="font-mono text-xs tabular-nums text-faint">
                {month.items.length} {month.items.length === 1 ? 'entry' : 'entries'}
              </p>
            </div>
            <ol data-entry-list="" data-wn-timeline="" className="mt-1">
              {month.items.map(({ row, at }, index) => (
                <EntryRow
                  key={row.title}
                  entry={row}
                  body={bodies[at]}
                  index={place.get(row.title) ?? 0}
                  panelId={`${baseId}-entry-${at}`}
                  opensDay={opensDay(month.items, index, dateOf)}
                  fresh={fresh.has(row.title)}
                  expanded={open === row.title}
                  onToggle={() => setOpen(open === row.title ? null : row.title)}
                />
              ))}
            </ol>
          </section>
        ))}
        {shown.length === 0 ? (
          <p className="border-y border-line px-6 py-10 text-sm text-muted">
            Nothing here matches “{query.trim()}”. Try fewer words, or Everything.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function FilterChip({
  label,
  area,
  count,
  selected,
  onSelect,
}: {
  label: string;
  area: Area | null;
  count: number;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-[color,background-color,border-color,transform] duration-[var(--micro)] ease-[var(--ease)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
        selected
          ? 'border-content bg-content text-surface'
          : 'border-line bg-raised text-muted hover:border-content/40 hover:text-content'
      }`}
    >
      {area ? (
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-[3px] ${TINT_CLASSES[AREA_TINT[area]].block}`}
        />
      ) : null}
      {label}
      <span
        className={`font-mono text-[0.6875rem] tabular-nums transition-colors duration-[var(--micro)] ${selected ? 'text-surface/75' : 'text-faint'}`}
      >
        {count}
      </span>
    </button>
  );
}
