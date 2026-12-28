'use client';

import { useId } from 'react';
import { Highlight } from '../../components/ui/highlight.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ago } from '../../lib/time.ts';
import { useDebounced } from '../../lib/use-debounced.ts';
import { useDirectSearch, useDownloadDirect } from './use-direct.ts';

/** A pause long enough to stop asking about half a word. */
const SEARCH_PAUSE_MS = 250;

/**
 * A search box over your own conversations. While it holds words, what it
 * found takes the list's place; picking a hit opens its conversation.
 */
export function DirectSearch({
  query,
  onQuery,
}: {
  query: string;
  onQuery: (query: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="border-b border-line px-3 py-2">
      <label htmlFor={id} className="sr-only">
        {t('direct.search')}
      </label>
      <input
        id={id}
        type="search"
        name="direct-search"
        autoComplete="off"
        value={query}
        maxLength={200}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && query) {
            event.stopPropagation();
            onQuery('');
          }
        }}
        placeholder={t('direct.searchPlaceholder')}
        className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
      />
    </div>
  );
}

/** What a search found, the latest first. */
export function DirectSearchResults({
  workspaceId,
  query,
  onSelect,
}: {
  workspaceId: string;
  query: string;
  onSelect: (conversationId: string) => void;
}) {
  const { t } = useT();
  const settled = useDebounced(query, SEARCH_PAUSE_MS);
  const search = useDirectSearch(workspaceId, settled);
  const results = search.data?.results ?? [];

  return (
    <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto p-2">
      {search.isError ? (
        <p role="alert" className="px-2 py-3 text-sm text-muted">
          {search.error instanceof ApiError ? search.error.message : t('direct.searchFailed')}
        </p>
      ) : search.isSuccess && results.length === 0 ? (
        <p className="px-2 py-3 text-sm text-faint">{t('direct.searchNone')}</p>
      ) : null}
      <ul className="space-y-px">
        {results.map((hit) => (
          <li key={hit.messageId}>
            <button
              type="button"
              onClick={() => onSelect(hit.conversationId)}
              className="w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-content">{hit.authorName}</span>
                <span className="shrink-0 text-[0.6875rem] text-faint">{ago(hit.createdAt)}</span>
              </span>
              <Highlight parts={hit.parts} className="mt-0.5 line-clamp-2 text-sm text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Take a copy of your own messages here: a file of every conversation you
 * are still in, by a link that works once, for minutes, in this browser.
 */
export function DownloadDirect({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const download = useDownloadDirect(workspaceId);
  return (
    <div className="border-t border-line px-4 py-3">
      <button
        type="button"
        onClick={() => download.mutate()}
        disabled={download.isPending}
        className="text-xs text-muted underline-offset-2 transition-colors hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60"
      >
        {download.isPending ? t('direct.preparing') : t('direct.download')}
      </button>
      <div aria-live="polite">
        {download.error ? (
          <p className="mt-1 text-xs text-danger-soft">
            {download.error instanceof ApiError
              ? download.error.message
              : t('direct.downloadFailed')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
