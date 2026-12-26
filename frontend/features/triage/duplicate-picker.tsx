'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { formatNumber } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reportHint } from '../issues/use-suggestions.ts';
import { escapeTo, TRIAGE_STYLES } from './triage-decisions.tsx';
import { matchesLine } from './triage-model.ts';

/** "82%", in the reader's own way of writing a share. */
const ALIKE: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };

/** How long the field waits after the last key before it searches. */
const SEARCH_SETTLE_MS = 250;

/**
 * Which issue this one is a copy of. First the duplicate model's matches,
 * each with how alike it judged them; a key or a few words search instead.
 * Choosing one counts as the model's hint taken, where it was the model's.
 */
export function DuplicatePicker({
  workspaceId,
  issueId,
  pending,
  onCancel,
  onPick,
}: {
  workspaceId: string;
  issueId: string;
  pending: boolean;
  onCancel: () => void;
  onPick: (duplicateOfId: string) => void;
}) {
  const { t, locale } = useT();
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => field.current?.focus(), []);
  useEffect(() => {
    const settle = setTimeout(() => setQuery(typed.trim()), SEARCH_SETTLE_MS);
    return () => clearTimeout(settle);
  }, [typed]);

  const matches = useQuery({
    queryKey: ['triage-similar', workspaceId, issueId, query],
    queryFn: () =>
      call(contracts['triage.similar'], {
        params: { workspaceId, issueId },
        query: query ? { q: query } : {},
      }),
  });
  const list = matches.data?.matches ?? [];

  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-xs text-muted">
        {t('triage.copyWhich')}
      </label>
      <input
        id={id}
        ref={field}
        type="search"
        name="duplicate-of"
        autoComplete="off"
        spellCheck={false}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          // Down from the field into the matches, as a list of choices would.
          if (event.key === 'ArrowDown') {
            const first =
              event.currentTarget.parentElement?.querySelector<HTMLElement>('ul button');
            if (first) {
              event.preventDefault();
              first.focus();
            }
            return;
          }
          escapeTo(onCancel)(event);
        }}
        className={TRIAGE_STYLES.FIELD}
      />
      <p className="text-xs text-faint" aria-live="polite">
        {matchesLine(query, matches.isSuccess, list.length, matches.isError, locale)}
      </p>
      {list.length > 0 ? (
        <ul className="grid gap-1">
          {list.map((match) => (
            <li key={match.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (match.score !== null) {
                    reportHint(workspaceId, 'duplicate', 'accepted', match.score);
                  }
                  onPick(match.id);
                }}
                className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                <span className="shrink-0 font-mono text-xs text-faint">{match.key}</span>
                <span className="min-w-0 flex-1 truncate text-content">{match.title}</span>
                {match.score !== null ? (
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {t('triage.alike', { share: formatNumber(match.score, ALIKE) })}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <span>
        <button type="button" onClick={onCancel} className={TRIAGE_STYLES.CANCEL}>
          {t('triage.notNow')}
        </button>
      </span>
    </div>
  );
}
