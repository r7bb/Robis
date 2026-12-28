'use client';

import {
  contracts,
  dropSearchFilter,
  parseSearchQuery,
  type SEARCH_KINDS,
  SEARCH_LIMIT_MAX,
  type SearchFilter,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  type FormEvent,
  type KeyboardEvent,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RecentSearchList } from '../../../../../components/recent-search-list.tsx';
import { Highlight } from '../../../../../components/ui/highlight.tsx';
import { ErrorState } from '../../../../../components/ui/primitives.tsx';
import { SearchFilterChips } from '../../../../../features/search/search-filter-chips.tsx';
import { SearchFilterHelp } from '../../../../../features/search/search-filter-help.tsx';
import { useFilterChoices } from '../../../../../features/search/use-filter-choices.ts';
import { useFilterSuggest } from '../../../../../features/search/use-filter-suggest.tsx';
import { call, type SearchHit } from '../../../../../lib/api.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../../../../lib/i18n/locales.ts';
import type { MessageKey } from '../../../../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../../../../lib/i18n/translate.ts';
import { listStep } from '../../../../../lib/list-keys.ts';
import { usePageTitle } from '../../../../../lib/page-title.ts';
import { useRecentSearches } from '../../../../../lib/recent-searches.ts';
import { edgeFade } from '../../../../../lib/scroll-edges.ts';
import { hitHref, kindFromParam, searchHref } from '../../../../../lib/search-links.ts';
import { useScrollEdges } from '../../../../../lib/use-scroll-edges.ts';
import { deviceTimeZone } from '../../../../../lib/use-time-zone.ts';
import { workspaceQuery } from '../../../../../lib/workspace-query.ts';

/**
 * Search results (C1): every match for a query in this workspace, or only
 * one kind of thing, with the matched words marked in each excerpt. The
 * query and the kind live in the address, so a search can be shared.
 */

type Kind = (typeof SEARCH_KINDS)[number];

/** The results' links, in order: what the keys move between. */
function resultLinks(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-result-link]')];
}

/**
 * Keys on the results (list-keys.ts): up and down, or J and K, between
 * them, Home and End to the ends; Up from the first goes back to the field.
 */
function onResultsKey(event: KeyboardEvent<HTMLUListElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const links = resultLinks();
  const at = links.indexOf(document.activeElement as HTMLElement);
  if (at === 0 && event.key === 'ArrowUp') {
    event.preventDefault();
    // The page's own field, not the top bar's (both are named q).
    document.querySelector<HTMLInputElement>('main input[name="q"]')?.focus();
    return;
  }
  const to = listStep(event.key, at, links.length);
  if (to === null) return;
  event.preventDefault();
  links[to]?.focus();
}

const TABS: { kind: Kind | null; label: MessageKey }[] = [
  { kind: null, label: 'searchPage.tab.all' },
  { kind: 'issue', label: 'searchPage.tab.issue' },
  { kind: 'document', label: 'searchPage.tab.document' },
  { kind: 'comment', label: 'searchPage.tab.comment' },
  { kind: 'message', label: 'searchPage.tab.message' },
  // Spaces: threads and the replies in them.
  { kind: 'thread', label: 'searchPage.tab.thread' },
  { kind: 'meeting', label: 'searchPage.tab.meeting' },
];

/** Over each result: what it is, or where it was said ("Chat in"). */
const KIND_LABELS: Record<Kind, MessageKey> = {
  issue: 'search.kind.issue',
  document: 'search.kind.document',
  comment: 'searchPage.kind.comment',
  message: 'searchPage.kind.message',
  thread: 'search.kind.thread',
  reply: 'search.kind.reply',
  meeting: 'search.kind.meeting',
};

function SearchResults() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const q = (params.get('q') ?? '').trim();
  const type = kindFromParam(params.get('type'));
  const { t, locale } = useT();
  usePageTitle(q ? t('searchPage.title', { query: q }) : t('nav.search'));

  const [input, setInput] = useState(q);
  const field = useRef<HTMLInputElement>(null);
  // Filters typed in the box (from:@ana, in:#ops…), each a chip under it.
  const filters = useMemo(() => parseSearchQuery(input).filters, [input]);
  const choices = useFilterChoices(workspaceId);
  const suggest = useFilterSuggest({ field, value: input, onChange: setInput, choices });
  // A search made here is offered again from the box at the top, as one made there is.
  const { recent, add: keepSearch, clear: clearRecent } = useRecentSearches(workspaceId);
  // Back and forward change the address; the field follows it.
  useEffect(() => setInput(q), [q]);

  const tabStrip = useRef<HTMLElement>(null);
  const tabEdges = useScrollEdges(tabStrip, type ?? 'all');
  // The kind chosen kept in sight, though it sits past a phone's edge (Meetings, say).
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new kind is what moves the marked tab
  useEffect(() => {
    tabStrip.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [type]);

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  const results = useQuery({
    queryKey: ['search-page', workspaceId, q, type],
    queryFn: () =>
      call(contracts['search.workspace'], {
        params: { workspaceId },
        // The days before:, after: and during: mean are this device's.
        query: {
          q,
          limit: SEARCH_LIMIT_MAX,
          timeZone: deviceTimeZone(),
          ...(type ? { type } : {}),
        },
      }),
    enabled: q.length > 0,
    staleTime: 30_000,
  });

  function run(words: string) {
    keepSearch(words);
    router.push(searchHref(workspaceId, words, type));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    run(input);
  }

  /** A chip's ×: the filter leaves the box, and the search, if it was run. */
  function dropFilter(filter: SearchFilter) {
    const next = dropSearchFilter(input, filter);
    setInput(next);
    field.current?.focus();
    if (input.trim() === q && next.trim()) run(next);
  }

  /** A line of the Filters list: put into the box, with what it names suggested. */
  function insertFilter(filter: string) {
    const next = input && !/\s$/.test(input) ? `${input} ${filter}` : `${input}${filter}`;
    setInput(next);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.length, next.length);
      suggest.track();
    });
  }

  if (workspace.isError)
    return <ErrorState message={(workspace.error as Error).message} locale={locale} />;

  return (
    // Inside the workspace frame, whose top bar names the workspace: no breadcrumb of its own.
    // On a phone the box sits at the foot of the screen, by the thumb, just
    // above the tab bar (and the keyboard, once it is up); first in the page
    // still, so it is the first thing reached by keys and read aloud.
    <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 pt-6 sm:px-6 sm:py-10 md:block">
      <h1 className="text-xl font-semibold tracking-tight text-content">{t('nav.search')}</h1>

      <form
        onSubmit={onSubmit}
        className="search-foot sticky bottom-0 z-10 order-last -mx-4 mt-auto flex flex-col gap-2 border-t border-line/70 bg-surface/90 px-4 py-3 sm:-mx-6 sm:px-6 backdrop-blur-xl md:static md:order-none md:mx-0 md:mt-4 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none"
      >
        <div className="relative flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              ref={field}
              type="search"
              name="q"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                suggest.track();
              }}
              onSelect={suggest.track}
              onBlur={suggest.close}
              onKeyDown={(event) => {
                if (suggest.onKeyDown(event)) return;
                // Down from the field goes on into the results.
                if (event.key !== 'ArrowDown') return;
                const first = resultLinks()[0];
                if (!first) return;
                event.preventDefault();
                first.focus();
              }}
              {...suggest.combobox}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={200}
              // Short enough for a phone's box; the line below says what it looks through.
              placeholder={t('searchPage.placeholder')}
              aria-label={t('search.label')}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            />
            {suggest.menu}
          </div>
          <SearchFilterHelp onInsert={insertFilter} />
          <button
            type="submit"
            disabled={!input.trim()}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
          >
            {t('searchPage.submit')}
          </button>
        </div>
        <SearchFilterChips filters={filters} choices={choices} onDrop={dropFilter} />
      </form>

      <nav
        ref={tabStrip}
        onScroll={tabEdges.measure}
        aria-label={t('searchPage.kinds')}
        // Seven tabs outgrow a phone: the strip scrolls sideways, not the page,
        // its edge fading while there are more tabs beyond it.
        className="mt-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]"
        style={{ maskImage: edgeFade(tabEdges), WebkitMaskImage: edgeFade(tabEdges) }}
      >
        {TABS.map((tab) => {
          const current = tab.kind === type;
          return (
            <Link
              key={tab.label}
              href={searchHref(workspaceId, q, tab.kind)}
              aria-current={current ? 'page' : undefined}
              className={[
                '-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors',
                current
                  ? 'border-accent text-content'
                  : 'border-transparent text-muted hover:text-content',
              ].join(' ')}
            >
              {t(tab.label)}
            </Link>
          );
        })}
      </nav>

      {q ? null : (
        <RecentSearchList
          recent={recent}
          onPick={(again) => {
            setInput(again);
            run(again);
          }}
          onClear={clearRecent}
        />
      )}

      <ResultList
        workspaceId={workspaceId}
        q={q}
        state={results}
        kindLabel={kindLabelOf(type, locale)}
      />
    </div>
  );
}

function ResultList({
  workspaceId,
  q,
  state,
  kindLabel,
}: {
  workspaceId: string;
  q: string;
  state: { data?: { results: SearchHit[] }; isPending: boolean; error: unknown };
  kindLabel: string | undefined;
}) {
  const { t, locale } = useT();
  const hits = state.data?.results ?? [];
  const said =
    q && !state.isPending && !state.error ? countLine(q, hits.length, kindLabel, locale) : '';

  return (
    <section className="mt-6">
      {/* Always mounted, so a new count is announced. */}
      <p className="min-h-5 text-sm text-faint" aria-live="polite">
        {said}
      </p>
      {!q && <p className="mt-2 text-sm text-muted">{t('searchPage.help')}</p>}
      {q && state.isPending && <ResultSkeleton />}
      {Boolean(state.error) && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(state.error as Error).message}
        </p>
      )}
      {hits.length > 0 && (
        <ul
          aria-label={t('searchPage.resultsLabel')}
          onKeyDown={onResultsKey}
          className="mt-3 divide-y divide-line rounded-lg border border-line bg-raised"
        >
          {hits.map((hit) => (
            <li key={`${hit.kind}:${hit.id}`}>
              <Link
                href={hitHref(workspaceId, hit)}
                data-result-link
                className="block px-4 py-3 transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
              >
                <span className="text-[0.625rem] text-faint">{t(KIND_LABELS[hit.kind])}</span>
                <span className="mt-0.5 block truncate text-sm font-medium text-content">
                  {hit.title}
                </span>
                <Highlight
                  parts={hit.parts}
                  className="mt-1 line-clamp-2 break-words text-sm text-muted"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The kind chosen, as a sentence says it ("in issues"); none for All. */
function kindLabelOf(type: Kind | null, locale: Locale): string | undefined {
  const tab = type ? TABS.find((one) => one.kind === type) : undefined;
  return tab ? translate(locale, tab.label).toLocaleLowerCase(locale) : undefined;
}

/** "12 results for “token”.", or what to say when there are none. */
function countLine(
  q: string,
  count: number,
  kindLabel: string | undefined,
  locale: Locale,
): string {
  if (count === 0) {
    return kindLabel
      ? translate(locale, 'searchPage.nothingIn', { query: q, kind: kindLabel })
      : translate(locale, 'search.nothingMatches', { query: q });
  }
  // A full page may have more behind it, so it is not called a total.
  if (count === SEARCH_LIMIT_MAX) return translate(locale, 'searchPage.first', { count, query: q });
  return translatePlural(locale, 'searchPage.results', count, { query: q });
}

/** Shaped like the results it stands in for. */
function ResultSkeleton() {
  return (
    <ul aria-hidden="true" className="mt-3 divide-y divide-line rounded-lg border border-line">
      {[0, 1, 2].map((row) => (
        <li key={row} className="space-y-2 px-4 py-3">
          <div className="h-2.5 w-14 animate-pulse rounded bg-surface motion-reduce:animate-none" />
          <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface motion-reduce:animate-none" />
          <div className="h-3 w-full animate-pulse rounded bg-surface motion-reduce:animate-none" />
        </li>
      ))}
    </ul>
  );
}

/** `useSearchParams` needs a boundary so the route can still be prerendered. */
export default function SearchPage() {
  const { t } = useT();
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-6 py-12 text-sm text-faint">
          {t('searchPage.loading')}
        </div>
      }
    >
      <SearchResults />
    </Suspense>
  );
}
