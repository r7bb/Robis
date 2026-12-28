'use client';

import { contracts } from '@robis/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { ON_TINT_FAINT } from '../../../lib/selection-ink.ts';
import { useDebounced } from '../../../lib/use-debounced.ts';
import type { CardPlace } from '../../chat/issue-hover-card.ts';
import { type IssueChoice, issueChoices, looksLikeIssueKey } from '../../spaces/spaces-model.ts';

/** How long typing rests before the picker searches. */
const SEARCH_PAUSE_MS = 200;
const NONE_LINKED: ReadonlySet<string> = new Set();
export const PICKER_WIDTH = 320;

/** Issues to choose from: the one a typed key names, then the workspace search's issues. */
function useChoices(workspaceId: string, typed: string) {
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
    choices: query ? issueChoices(keyed, hits, NONE_LINKED) : [],
    searching: found.isFetching || byKey.isFetching,
  };
}

/**
 * Find an issue to name in the document, by its key or its words; the
 * chosen issue's key goes in where the caret was, and reads as a chip.
 */
export function IssuePicker({
  workspaceId,
  place,
  onPick,
  onClose,
}: {
  workspaceId: string;
  place: CardPlace;
  onPick: (key: string) => void;
  /** `refocus`: put the caret back in the text, as Escape does; not when focus went elsewhere. */
  onClose: (refocus: boolean) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);
  const { query, choices, searching } = useChoices(workspaceId, typed);
  const listId = useId();

  async function pick(choice: IssueChoice) {
    if (choice.key) return onPick(choice.key);
    try {
      // A search hit has the issue's words, not its key: its page has both.
      const { issue } = await queryClient.fetchQuery({
        queryKey: ['issue', workspaceId, choice.id],
        queryFn: () =>
          call(contracts['issues.get'], { params: { workspaceId, issueId: choice.id } }),
      });
      onPick(issue.key);
    } catch {
      setFailed(true);
    }
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((at) => (choices.length === 0 ? 0 : (at + step + choices.length) % choices.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const choice = choices[active] ?? choices[0];
      if (choice) void pick(choice);
    }
  }

  const status = failed
    ? t('doc.editor.issueFailed')
    : query && choices.length === 0 && !searching
      ? t('doc.editor.issueNone')
      : t('doc.editor.issueHint');

  return createPortal(
    <div
      role="dialog"
      aria-label={t('doc.editor.issue')}
      style={{ left: place.left, top: place.top, bottom: place.bottom, width: PICKER_WIDTH }}
      className="fixed z-50 max-w-[calc(100vw-1rem)] rounded-xl border border-line/80 bg-raised p-2 shadow-card"
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: opened on purpose to find an issue
        autoFocus
        type="search"
        role="combobox"
        aria-expanded={choices.length > 0}
        aria-controls={listId}
        aria-activedescendant={choices.length > 0 ? `${listId}-${active}` : undefined}
        aria-label={t('doc.editor.issueFind')}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setActive(0);
          setFailed(false);
        }}
        onKeyDown={keys}
        onBlur={() => onClose(false)}
        placeholder={t('doc.editor.issuePlaceholder')}
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:text-sm"
      />
      <div id={listId} role="listbox" aria-label={t('doc.editor.issueChoices')} className="mt-1">
        {choices.map((choice, index) => (
          // biome-ignore lint/a11y/useFocusableInteractive: an active descendant; the focus stays in the field that owns the list
          <div
            key={choice.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            onMouseDown={(event) => {
              event.preventDefault();
              void pick(choice);
            }}
            className={`group flex cursor-pointer items-baseline gap-2 rounded-lg px-2.5 py-2 text-sm ${
              index === active ? 'bg-accent/15 text-content' : 'text-content hover:bg-content/5'
            }`}
          >
            {choice.key ? (
              <span className={`shrink-0 font-mono text-xs ${ON_TINT_FAINT}`}>{choice.key}</span>
            ) : null}
            <span className="min-w-0 truncate">{choice.title}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 px-1 text-xs text-faint" aria-live="polite">
        {status}
      </p>
    </div>,
    document.body,
  );
}
