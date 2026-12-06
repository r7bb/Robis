'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { formatExact, formatRelative } from '../../lib/time.ts';
import { historyLine } from './history-lines.ts';

/** Who made a change, as a sentence starts: an automation rule or the system is named as such. */
function who(change: { actorName: string | null; actorKind: string }): string {
  if (change.actorKind === 'rule') return 'An automation';
  if (change.actorKind === 'system' || !change.actorName) return 'Robis';
  return change.actorName;
}

/**
 * An issue's history, folded away under the comments: who changed what,
 * newest first. Read only once opened, and kept fresh with the issue (its
 * key sits under the issue's, which the page refreshes on every change).
 */
export function IssueHistory({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ['issue', workspaceId, issueId, 'history'],
    queryFn: () => call(contracts['issues.history'], { params: { workspaceId, issueId } }),
    enabled: open,
  });
  const changes = history.data?.changes ?? [];

  return (
    <details
      className="group mt-8"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer select-none rounded text-xs font-medium uppercase tracking-wide text-faint transition-colors hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        History
      </summary>
      {history.isPending && open ? (
        <p className="mt-3 text-sm text-faint">Reading…</p>
      ) : history.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger-soft">
          The history could not be read. Try again in a moment.
        </p>
      ) : (
        <ol className="mt-3 space-y-2 border-l border-line pl-4">
          {changes.map((change) => (
            <li key={change.seq} className="relative text-sm text-muted">
              <span
                aria-hidden="true"
                className="absolute -left-[1.3rem] top-2 h-1.5 w-1.5 rounded-full bg-line"
              />
              <span className="text-content">{who(change)}</span> {historyLine(change)}
              <time
                dateTime={new Date(change.at).toISOString()}
                title={formatExact(change.at)}
                className="ml-2 text-xs text-faint"
              >
                {formatRelative(change.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
