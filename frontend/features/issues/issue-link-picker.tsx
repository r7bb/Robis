'use client';

import { contracts } from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useDebounced } from '../../lib/use-debounced.ts';
import { type IssueChoice, issueChoices, looksLikeIssueKey } from '../spaces/spaces-model.ts';

/** How long typing rests before the picker searches. */
const SEARCH_PAUSE_MS = 200;

/**
 * Issues to choose from as `typed` reads: the one a typed key names, then
 * the workspace search's issues, leaving out those in `linkedIds`. The
 * search answers only with issues the reader may open.
 */
export function useIssueChoices(
  workspaceId: string,
  typed: string,
  linkedIds: ReadonlySet<string>,
) {
  const query = useDebounced(typed.trim(), SEARCH_PAUSE_MS);
  const byKey = useQuery({
    queryKey: ['issue-key', workspaceId, query.toUpperCase()],
    queryFn: () =>
      call(contracts['issues.byKey'], { params: { workspaceId, key: query } }).catch(() => null),
    enabled: looksLikeIssueKey(query),
    staleTime: 30_000,
  });
  const found = useQuery({
    queryKey: ['issue-link-search', workspaceId, query],
    queryFn: () =>
      call(contracts['search.workspace'], {
        params: { workspaceId },
        query: { q: query, type: 'issue', limit: 8 },
      }),
    enabled: query.length > 1,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const keyed: IssueChoice | null =
    looksLikeIssueKey(query) && byKey.data ? { ...byKey.data.issue } : null;
  const hits: IssueChoice[] = (found.data?.results ?? []).map((hit) => ({
    id: hit.issueId ?? hit.id,
    title: hit.title,
    key: null,
  }));
  return {
    query,
    choices: query ? issueChoices(keyed, hits, linkedIds) : [],
    searching: found.isFetching || byKey.isFetching,
  };
}

/**
 * Find an issue to link, by its key or its words: Enter links the first
 * one, Escape closes. What linking does is the caller's (`onPick`), and so
 * is whether it is under way or failed.
 */
export function IssueLinkPicker({
  workspaceId,
  linkedIds,
  pending,
  error,
  onPick,
  onClose,
}: {
  workspaceId: string;
  /** Already linked, so not offered. */
  linkedIds: ReadonlySet<string>;
  pending: boolean;
  error: Error | null;
  onPick: (issueId: string) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const [typed, setTyped] = useState('');
  const { query, choices, searching } = useIssueChoices(workspaceId, typed, linkedIds);
  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const first = choices[0];
      if (first && !pending) onPick(first.id);
    }
  }
  return (
    <div className="mt-3">
      <label className="block text-xs font-medium text-muted">
        {t('linked.find')}
        <input
          // biome-ignore lint/a11y/noAutofocus: opened on purpose by Link an issue
          autoFocus
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={keys}
          placeholder={t('linked.placeholder')}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:text-sm"
        />
      </label>
      {query && choices.length > 0 ? (
        <ul aria-label={t('linked.choices')} className="mt-2 space-y-0.5">
          {choices.map((choice) => (
            <li key={choice.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => onPick(choice.id)}
                className="flex min-h-10 w-full items-baseline gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                {choice.key ? (
                  <span className="shrink-0 font-mono text-xs text-faint">{choice.key}</span>
                ) : null}
                <span className="min-w-0 truncate">{choice.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-xs text-faint" aria-live="polite">
        {query && choices.length === 0 && !searching ? t('linked.none') : t('linked.keys')}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {error instanceof ApiError ? error.message : t('linked.failed')}
        </p>
      ) : null}
    </div>
  );
}
