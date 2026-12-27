'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { call, type SearchHit } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { useRecentSearches } from '../lib/recent-searches.ts';
import { hitHref, searchHref } from '../lib/search-links.ts';
import { useTimeZone } from '../lib/use-time-zone.ts';
import { Highlight } from './ui/highlight.tsx';

/** Wait this long after typing stops before querying. */
const DEBOUNCE_MS = 200;

/** What kind of thing each result is, in the reader's language. */
const KIND_LABELS: Record<SearchHit['kind'], MessageKey> = {
  issue: 'search.kind.issue',
  document: 'search.kind.document',
  comment: 'search.kind.comment',
  message: 'search.kind.message',
  thread: 'search.kind.thread',
  reply: 'search.kind.reply',
  meeting: 'search.kind.meeting',
};

/** `trailing` sits inside the field's right edge: the shell puts the palette's shortcut there. */
export function SearchBox({
  workspaceId,
  trailing,
}: {
  workspaceId: string;
  trailing?: ReactNode;
}) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { t, plural } = useT();
  // What you searched for before, here on this device, offered while the box is empty.
  const { recent, add: keepSearch, clear: clearRecent } = useRecentSearches(workspaceId);

  // Debounce so a full-text query does not run on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Filters typed here (during:today…) read days on this device's clock.
  const timeZone = useTimeZone();

  const results = useQuery({
    queryKey: ['search', workspaceId, query, timeZone],
    queryFn: () =>
      call(contracts['search.workspace'], {
        params: { workspaceId },
        query: { q: query, timeZone },
      }),
    enabled: query.length > 0,
    // Results for a given query do not change often, and re-running a
    // full-text search on every focus is wasteful.
    staleTime: 30_000,
  });

  const hits = results.data?.results ?? [];

  return (
    <div ref={containerRef} className="relative">
      <SearchIcon />
      {/* `text-ellipsis` so a box narrower than its placeholder ends in "…"
          rather than a word sliced in half. */}
      <input
        type="search"
        name="q"
        autoComplete="off"
        enterKeyHint="search"
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        // Enter opens every result, on the results page.
        onKeyDown={(event) => {
          // Not while an input method is still composing: that Enter confirms a word.
          if (event.key !== 'Enter' || event.nativeEvent.isComposing || !input.trim()) return;
          setOpen(false);
          keepSearch(input);
          router.push(searchHref(workspaceId, input));
        }}
        placeholder={t('nav.search')}
        aria-label={t('search.label')}
        className={`w-full text-ellipsis rounded-lg border border-line/80 bg-raised py-2 pl-9 ${trailing ? 'pr-16' : 'pr-3'} text-sm text-content outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-search-cancel-button]:hidden`}
      />
      {trailing && (
        <div className="absolute right-1.5 top-[1.125rem] -translate-y-1/2">{trailing}</div>
      )}

      {/* Only a short count is spoken, not the whole list of results. The
          live region is always mounted: one that appears together with its
          content is often not announced at all. */}
      <p aria-live="polite" className="sr-only">
        {open && query.length > 0 ? searchStatus(results.isPending, hits.length, t, plural) : ''}
      </p>
      <div>
        {open && !input.trim() && recent.length > 0 ? (
          <RecentSearches
            recent={recent}
            onPick={(again) => {
              setInput(again);
              setQuery(again);
            }}
            onClear={clearRecent}
          />
        ) : null}
        {open && query.length > 0 && (
          <div className="absolute z-10 mt-2 w-full overflow-hidden rounded-xl border border-line bg-raised shadow-pop">
            {results.isPending ? (
              <p className="px-4 py-4 text-sm text-faint">{t('search.searching')}</p>
            ) : hits.length === 0 ? (
              <p className="px-4 py-4 text-sm text-faint">
                {t('search.nothingMatches', { query })}
              </p>
            ) : (
              <ul className="max-h-96 divide-y divide-line/60 overflow-y-auto">
                {hits.map((hit) => (
                  <li key={`${hit.kind}:${hit.id}`}>
                    <Link
                      href={hitHref(workspaceId, hit)}
                      onClick={() => {
                        keepSearch(query);
                        setOpen(false);
                      }}
                      className="block px-4 py-3 hover:bg-surface"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-content">{hit.title}</span>
                        <span className="shrink-0 text-xs text-faint">
                          {t(KIND_LABELS[hit.kind])}
                        </span>
                      </div>

                      <Highlight
                        parts={hit.parts}
                        className="mt-1 line-clamp-2 text-xs text-faint"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={searchHref(workspaceId, query)}
              onClick={() => setOpen(false)}
              className="block border-t border-line px-4 py-2.5 text-xs text-muted hover:bg-surface hover:text-content"
            >
              {t('search.allResults', { query })}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

/** What a screen reader hears while results arrive: a count, never the list itself. */
function searchStatus(
  pending: boolean,
  count: number,
  t: ReturnType<typeof useT>['t'],
  plural: ReturnType<typeof useT>['plural'],
): string {
  if (pending) return t('search.searching');
  if (count === 0) return t('search.noResults');
  return plural('search.results', count);
}

/** Your recent searches, one press to run again, and a way to forget them. */
function RecentSearches({
  recent,
  onPick,
  onClear,
}: {
  recent: readonly string[];
  onPick: (query: string) => void;
  onClear: () => void;
}) {
  const { t } = useT();
  return (
    <div className="absolute z-10 mt-2 w-full overflow-hidden rounded-xl border border-line bg-raised shadow-pop">
      <div className="flex items-center justify-between px-4 pt-2.5 pb-1">
        <span className="text-xs font-medium text-faint">{t('hold.recent')}</span>
        <button
          type="button"
          onClick={onClear}
          className="-mr-1 rounded px-1 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('search.clear')}
        </button>
      </div>
      <ul aria-label={t('hold.recent')} className="pb-1.5">
        {recent.map((again) => (
          <li key={again}>
            <button
              type="button"
              onClick={() => onPick(again)}
              className="block w-full truncate px-4 py-2 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
            >
              {again}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Drawn to match `TrashIcon` in `delete-button.tsx`: same grid, same stroke. */
function SearchIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint"
    >
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3.25 3.25" />
    </svg>
  );
}
