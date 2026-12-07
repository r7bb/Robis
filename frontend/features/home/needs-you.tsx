'use client';

import Link from 'next/link';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import type { AssignedIssue } from './use-overview.ts';

/**
 * The open issues assigned to you, across every workspace, what is due
 * soonest first (overdue at the top) and the rest most recently touched:
 * the home's answer to "what should I do next".
 */
export function NeedsYou({
  issues,
  loading,
}: {
  issues: readonly AssignedIssue[];
  loading: boolean;
}) {
  return (
    <section
      aria-labelledby="home-needs-you"
      className="min-w-0 rounded-2xl border border-line bg-raised p-5 shadow-[0_12px_40px_rgb(8_9_12/0.45)] fit:flex fit:min-h-0 fit:flex-1 fit:flex-col"
    >
      <h2 id="home-needs-you" className="text-sm font-semibold text-content">
        Assigned to you
      </h2>

      {loading ? (
        <div aria-hidden="true" className="mt-4 space-y-2">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-9 animate-pulse rounded-lg bg-surface/70" />
          ))}
        </div>
      ) : issues.length === 0 ? (
        <p className="mt-4 text-sm text-faint">
          Nothing is waiting on you. Issues assigned to you show up here.
        </p>
      ) : (
        <ul className="mt-3 fit:min-h-0 fit:flex-1 fit:overflow-y-auto fit:overscroll-contain space-y-1">
          {issues.map((issue, index) => (
            <li
              key={issue.id}
              className="home-feed-item"
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <Link
                href={`/workspaces/${issue.workspaceId}/issues/${issue.id}`}
                className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-surface/60 focus-visible:bg-surface/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <span className="w-16 shrink-0 font-mono text-xs text-faint">{issue.key}</span>
                <span className="min-w-0 flex-1 truncate text-content">{issue.title}</span>
                {issue.dueOn ? (
                  <span className="shrink-0">
                    <DueChip dueOn={issue.dueOn} finished={false} />
                  </span>
                ) : null}
                <span className="hidden shrink-0 text-xs text-muted sm:inline">
                  {issue.workspaceName}
                </span>
                <span className="shrink-0">
                  <StatusBadge status={issue.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
