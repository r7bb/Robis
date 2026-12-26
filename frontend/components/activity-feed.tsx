'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ACTIVITY_PAGE, describeFold, foldActivity, moreToShow } from '../lib/activity-folds.ts';
import { call } from '../lib/api.ts';
import { formatDateTime } from '../lib/i18n/format.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { ago } from '../lib/time.ts';
import { AgentBadge, RuleBadge } from './ui/primitives.tsx';

/**
 * The workspace audit trail.
 *
 * These rows were already being written on every mutation and served by
 * `/workspaces/:id/activity`; nothing rendered them. The trail is append-only
 * and never edited, so this is a read-only view by construction -- there is
 * deliberately no control here to hide or remove an entry.
 *
 * Events are described from stored payloads rather than by refetching the
 * entities they mention. An audit entry has to stay truthful about what
 * happened even after the issue is deleted or the title changes, so it records
 * what the values were at the time rather than pointing at what they are now.
 */

export function ActivityFeed({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const activity = useQuery({
    queryKey: ['activity', workspaceId],
    queryFn: () => call(contracts['workspaces.activity'], { params: { workspaceId } }),
  });
  const [shown, setShown] = useState(ACTIVITY_PAGE);
  // After Show more, the keyboard goes to the first line it added, as the
  // button is gone once the last of the kept trail is showing.
  const [focusFrom, setFocusFrom] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (focusFrom === null) return;
    (list.current?.children[focusFrom] as HTMLElement | undefined)?.focus();
    setFocusFrom(null);
  }, [focusFrom]);

  // Errors stay silent: the feed is supplementary, and a red box here would
  // be louder than the information is worth. An empty trail is a real state
  // rather than a failure -- a workspace created before auditing existed, or
  // one seeded straight into the database, genuinely has no entries.
  if (activity.isError) return null;

  const events = activity.data?.events ?? [];
  // A burst of edits to one issue is one line, so each page shown reaches further back.
  const folds = foldActivity(events);
  const more = moreToShow(folds.length, shown);

  return (
    // The page's own title already says Activity, so the heading is for
    // screen readers only rather than a second, shouting copy of it.
    <section className="mt-6" aria-labelledby="activity-feed-heading">
      <h2 id="activity-feed-heading" className="sr-only">
        {t('nav.activity')}
      </h2>

      {events.length === 0 && !activity.isPending && (
        <p className="rounded-lg border border-line bg-raised px-4 py-6 text-center text-sm text-faint">
          {t('activity.empty')}
        </p>
      )}

      <ul
        ref={list}
        className="divide-y divide-line rounded-lg border border-line bg-raised empty:hidden"
      >
        {folds.slice(0, shown).map((fold) => (
          // Who and when on the first line, what on the second. On one line
          // a name with an Agent badge left the words a column a few letters
          // wide in the side panel, and they ran under the time.
          <li
            key={fold.newest.id}
            tabIndex={-1}
            className="px-4 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium text-content">
                  {fold.newest.actorKind === 'rule'
                    ? t('activity.automation')
                    : (fold.newest.actorName ?? t('activity.someone'))}
                </span>
                {fold.newest.actorKind === 'agent' && <AgentBadge locale={locale} />}
                {fold.newest.actorKind === 'rule' && <RuleBadge locale={locale} />}
              </span>
              <time
                dateTime={fold.newest.createdAt}
                title={formatDateTime(fold.newest.createdAt)}
                className="shrink-0 text-xs text-faint"
              >
                {ago(fold.newest.createdAt)}
              </time>
            </div>
            <p className="mt-0.5 text-muted">{describeFold(fold, locale)}</p>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button
          type="button"
          onClick={() => {
            setFocusFrom(shown);
            setShown(shown + more);
          }}
          className="mt-2 inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
        >
          {t('activity.showMore', { count: String(more) })}
        </button>
      )}
    </section>
  );
}
