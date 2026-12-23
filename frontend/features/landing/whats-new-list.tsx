'use client';

import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react';
import { lastSeenEntry, newSince, rememberSeenEntry } from '../../lib/whats-new-seen.ts';
import type { Area, Entry } from './changelog.ts';
import { entrySlug, matchesSearch } from './whats-new-search.ts';

/** What a row shows closed: the rest of an entry arrives already rendered. */
type Row = Pick<Entry, 'title' | 'date' | 'area' | 'brief'>;

/**
 * The changelog's list: filter by area, and open an entry to see the
 * evidence behind it. Each row is a real button with `aria-expanded`, so it
 * works the same from a keyboard and a screen reader as it does with a
 * mouse. The entries' bodies are rendered on the server (`whats-new.tsx`)
 * and passed in, so the changelog is not part of the page's JavaScript.
 *
 * The motion lives in CSS (`[data-entry-*]` in globals.css): panels unfold
 * to their natural height, the icon morphs, and a filter change lets the
 * list settle in. A closed panel stays in the DOM so it can animate, and is
 * `inert` so nothing inside it takes focus or is read out.
 */
export function WhatsNewList({
  rows,
  areas,
  bodies,
  intro,
  linked = false,
}: {
  rows: readonly Row[];
  areas: readonly Area[];
  /** Each row's opened body, in the same order as `rows`. */
  bodies: readonly ReactNode[];
  intro: ReactNode;
  /**
   * On its own page: the address holds the search, the area and the open
   * entry (`#its-title`), so any of them can be shared and opens as it was.
   */
  linked?: boolean;
}) {
  const [area, setArea] = useState<Area | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(rows[0]?.title ?? null);
  useAddress(linked, rows, areas, { query, area, open }, { setQuery, setArea, setOpen });
  const fresh = useFreshSinceLastVisit(rows);
  const baseId = useId();

  // The search narrows every area alike; the counts say what each holds of it.
  const found = rows.map((row, at) => ({ row, at })).filter(({ row }) => matchesSearch(row, query));
  const shown = found.filter(({ row }) => !area || row.area === area);
  const countFor = (candidate: Area | null) =>
    candidate ? found.filter(({ row }) => row.area === candidate).length : found.length;

  return (
    <div className="grid gap-[clamp(2.5rem,5vw,5rem)] lg:grid-cols-12">
      <div className="lg:col-span-4">
        <div className="lg:sticky lg:top-28">
          {intro}

          <fieldset className="mt-8 flex flex-wrap gap-2">
            <legend className="sr-only">Filter by area</legend>
            {[null, ...areas].map((candidate) => (
              <FilterChip
                key={candidate ?? 'all'}
                label={candidate ?? 'Everything'}
                count={countFor(candidate)}
                selected={area === candidate}
                onSelect={() => setArea(candidate)}
              />
            ))}
          </fieldset>
          {/* A label you can see: a placeholder disappears as soon as you type. */}
          <label htmlFor={`${baseId}-search`} className="mt-5 block text-sm text-muted">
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
            placeholder="Search"
            className="mt-2 w-full max-w-md rounded-full border border-white/10 bg-transparent px-4 py-1.5 text-sm text-content placeholder:text-faint focus-visible:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          />
          <p aria-live="polite" className="sr-only">
            {query.trim() ? `${shown.length} found` : ''}
          </p>
          <p data-copy-said="" aria-live="polite" className="sr-only" />
        </div>
      </div>

      {/* Keyed by the filter, so a change re-runs the staggered entrance
          rather than swapping rows in place. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the clicks it catches are its entries' own Copy link buttons, which a keyboard presses as buttons */}
      <ol
        key={area ?? 'all'}
        data-entry-list=""
        onClick={copyEntryLink}
        className="border-t border-white/10 lg:col-span-8"
      >
        {shown.map(({ row, at }, index) => (
          <EntryRow
            key={row.title}
            entry={row}
            body={bodies[at]}
            index={index}
            panelId={`${baseId}-${index}`}
            fresh={fresh.has(row.title)}
            expanded={open === row.title}
            onToggle={() => setOpen(open === row.title ? null : row.title)}
          />
        ))}
      </ol>
      {shown.length === 0 ? (
        <p className="text-sm text-faint lg:col-span-8 lg:col-start-5">
          Nothing here matches “{query.trim()}”. Try fewer words, or Everything.
        </p>
      ) : null}
    </div>
  );
}

function FilterChip({
  label,
  count,
  selected,
  onSelect,
}: {
  label: string;
  count: number;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition-[color,background-color,border-color,transform] duration-[var(--micro)] ease-[var(--ease)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
        selected
          ? 'border-accent-soft/60 bg-accent/15 text-content'
          : 'border-white/10 text-muted hover:border-white/20 hover:text-content'
      }`}
    >
      {label}
      <span
        className={`font-mono text-[11px] tabular-nums transition-colors duration-[var(--micro)] ${selected ? 'text-accent-soft' : 'text-faint'}`}
      >
        {count}
      </span>
    </button>
  );
}

/** How long a copied link's button says so. */
const COPIED_MS = 2000;

/**
 * Every entry's Copy link, caught here rather than one handler each: the
 * entries are many, and a button each would all wake up with the page. The
 * button says it was copied for a moment (`data-copied`), and a screen
 * reader is told.
 */
function copyEntryLink(event: MouseEvent<HTMLOListElement>) {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy-entry]');
  if (!button) return;
  const link = `${window.location.origin}/whats-new#${button.dataset.copyEntry}`;
  void navigator.clipboard
    .writeText(link)
    .then(() => {
      button.dataset.copied = '';
      button.textContent = 'Link copied';
      say('Link copied');
      window.setTimeout(() => {
        delete button.dataset.copied;
        button.textContent = 'Copy link';
      }, COPIED_MS);
    })
    .catch(() => {
      button.textContent = 'Could not copy';
      say('Could not copy the link');
    });
}

/** Tell a screen reader, through the list's own polite line. */
function say(words: string) {
  const line = document.querySelector('[data-copy-said]');
  if (line) line.textContent = words;
}

/** Longer than an entry takes to fold away, so the page above has stopped moving. */
const SETTLE_MS = 600;

/**
 * The list's place in the address, on its own page: read once on arriving
 * (the search, the area, and the entry the hash names, opened and brought
 * into view), then kept as they change, without filling the history.
 */
function useAddress(
  linked: boolean,
  rows: readonly Row[],
  areas: readonly Area[],
  now: { query: string; area: Area | null; open: string | null },
  set: {
    setQuery: (query: string) => void;
    setArea: (area: Area | null) => void;
    setOpen: (title: string | null) => void;
  },
) {
  const [read, setRead] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, on arriving.
  useEffect(() => {
    if (!linked) return;
    const params = new URLSearchParams(window.location.search);
    set.setQuery(params.get('q') ?? '');
    const area = params.get('area');
    set.setArea(areas.find((candidate) => candidate === area) ?? null);
    const named = rows.find((row) => entrySlug(row.title) === window.location.hash.slice(1));
    if (named) {
      set.setOpen(named.title);
      const bring = () =>
        document.getElementById(entrySlug(named.title))?.scrollIntoView({ block: 'start' });
      requestAnimationFrame(bring);
      // Again once the newest, open by itself, has folded away above it.
      window.setTimeout(bring, SETTLE_MS);
    }
    setRead(true);
  }, [linked]);

  useEffect(() => {
    if (!linked || !read) return;
    const params = new URLSearchParams();
    if (now.query.trim()) params.set('q', now.query.trim());
    if (now.area) params.set('area', now.area);
    const search = params.toString();
    // The newest opens by itself, so it needs no anchor to say so.
    const hash = now.open && now.open !== rows[0]?.title ? `#${entrySlug(now.open)}` : '';
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}${hash}`,
    );
  }, [linked, read, rows, now.query, now.area, now.open]);
}

/**
 * The entries added since this device last opened the page, read once on
 * arrival; the newest is then remembered, so the next visit starts there.
 */
function useFreshSinceLastVisit(rows: readonly Row[]): ReadonlySet<string> {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  // The rows come from the server once, so this runs once per visit.
  useEffect(() => {
    const newest = rows[0]?.title;
    if (!newest) return;
    setFresh(
      newSince(
        rows.map((row) => row.title),
        lastSeenEntry(),
      ),
    );
    rememberSeenEntry(newest);
  }, [rows]);
  return fresh;
}

function EntryRow({
  entry,
  body,
  index,
  panelId,
  fresh,
  expanded,
  onToggle,
}: {
  entry: Row;
  body: ReactNode;
  index: number;
  panelId: string;
  /** Added since this device last opened the page. */
  fresh: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <li
      id={entrySlug(entry.title)}
      data-entry-row=""
      data-open={expanded}
      style={{ '--entry-index': index } as CSSProperties}
      className="scroll-mt-28 border-b border-white/10"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1.5 py-5 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] sm:gap-y-0 pl-4 pr-1 text-left transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-white/[0.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
      >
        {/* Above the title on a phone, in its own column from `sm` up. */}
        <time
          dateTime={entry.date}
          className="col-start-1 row-start-1 font-mono text-xs tabular-nums text-faint"
        >
          {entry.date}
        </time>
        <span className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
          <span
            className={`block text-lg font-medium tracking-[-0.01em] transition-colors duration-[var(--micro)] ease-[var(--ease)] ${expanded ? 'text-content' : 'text-content/85 group-hover:text-content'}`}
          >
            {entry.title}
          </span>
          <span className="mt-1 flex items-center gap-2 text-xs text-faint">
            {entry.area}
            {fresh ? (
              <span className="rounded-full border border-accent-soft/40 px-1.5 py-px text-[0.6875rem] font-medium text-accent-soft">
                New<span className="sr-only"> since your last visit</span>
              </span>
            ) : null}
          </span>
        </span>
        <span
          aria-hidden="true"
          data-entry-icon=""
          className={`col-start-2 row-span-2 row-start-1 self-center transition-colors duration-[var(--micro)] sm:col-start-3 sm:row-span-1 ${expanded ? 'text-accent-soft' : 'text-faint group-hover:text-muted'}`}
        />
      </button>

      <div id={panelId} data-entry-panel="" data-open={expanded} inert={!expanded}>
        <div>{body}</div>
      </div>
    </li>
  );
}
