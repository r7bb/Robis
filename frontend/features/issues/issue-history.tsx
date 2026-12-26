'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { formatExact, formatRelative } from '../../lib/time.ts';
import { foldHistory, foldLine, foldSpan } from './history-lines.ts';

/** Who made a change, as a sentence starts: an automation rule or the system is named as such. */
function who(change: { actorName: string | null; actorKind: string }, locale: Locale): string {
  if (change.actorKind === 'rule') return translate(locale, 'history.automation');
  if (change.actorKind === 'system' || !change.actorName) return 'Robis';
  return change.actorName;
}

/**
 * An issue's history, folded away under the comments: who changed what,
 * newest first, with a burst of edits or moves by one hand on one line. Read only once opened, and kept fresh with the issue (its
 * key sits under the issue's, which the page refreshes on every change).
 */
export function IssueHistory({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ['issue', workspaceId, issueId, 'history'],
    queryFn: () => call(contracts['issues.history'], { params: { workspaceId, issueId } }),
    enabled: open,
  });
  const folds = foldHistory(history.data?.changes ?? []);

  return (
    <details
      className="group mt-8"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer select-none rounded text-xs font-semibold text-faint transition-colors hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {t('history.title')}
      </summary>
      {history.isPending && open ? (
        <p className="mt-3 text-sm text-faint">{t('history.reading')}</p>
      ) : history.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger-soft">
          {t('history.failed')}
        </p>
      ) : (
        <ol className="mt-3 space-y-2 border-l border-line pl-4">
          {folds.map((fold) => (
            <li key={fold.newest.seq} className="relative text-sm text-muted">
              <span
                aria-hidden="true"
                className="absolute -left-[1.3rem] top-2 h-1.5 w-1.5 rounded-full bg-line"
              />
              <span className="text-content">{who(fold.newest, locale)}</span>{' '}
              {foldLine(fold, locale)}
              <time
                dateTime={new Date(fold.newest.at).toISOString()}
                title={foldSpan(fold, formatExact, locale)}
                className="ml-2 text-xs text-faint"
              >
                {formatRelative(fold.newest.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
