'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import type { AssignedIssue } from './use-overview.ts';

/** How many show before Show all. */
const SHOWN = 6;

/**
 * The open issues assigned to you, across every workspace, what is due
 * soonest first (overdue at the top) and the rest most recently touched:
 * the home's answer to "what should I do next". Each row reads whole: its
 * title over two lines at most, then its key, its workspace in that
 * workspace's colour and when it is due, with its status beside it.
 */
export function NeedsYou({
  issues,
  total,
  loading,
  accentBy,
}: {
  issues: readonly AssignedIssue[];
  /** How many are open and yours in all; the list holds those due soonest. */
  total: number;
  loading: boolean;
  /** Each workspace's accent, as `r g b`, so a row says whose it is at a glance. */
  accentBy: ReadonlyMap<string, string>;
}) {
  return (
    <section
      aria-labelledby="home-needs-you"
      className="glance-card min-w-0 rounded-2xl border border-line bg-raised p-5 shadow-[0_12px_40px_rgb(8_9_12/0.45)] sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="home-needs-you" className="text-base font-semibold text-content">
          Assigned to you
        </h2>
        {total > 0 ? <span className="text-sm tabular-nums text-muted">{total} open</span> : null}
      </div>

      <div className="glance-card-body">
        {loading ? (
          <div aria-hidden="true" className="mt-4 space-y-2">
            {[0, 1, 2].map((n) => (
              <div key={n} className="h-16 animate-pulse rounded-xl bg-surface/70" />
            ))}
          </div>
        ) : issues.length === 0 ? (
          <p className="mt-4 text-[15px] leading-relaxed text-faint">
            Nothing is waiting on you. Issues assigned to you show up here, what is due first.
          </p>
        ) : (
          <AssignedList issues={issues} total={total} accentBy={accentBy} />
        )}
      </div>
    </section>
  );
}

/** The rows: the first few, then the rest on asking, and how many more wait elsewhere. */
function AssignedList({
  issues,
  total,
  accentBy,
}: {
  issues: readonly AssignedIssue[];
  total: number;
  accentBy: ReadonlyMap<string, string>;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? issues : issues.slice(0, SHOWN);
  return (
    <>
      <ul className="mt-3 space-y-1">
        {shown.map((issue, index) => (
          <li
            key={issue.id}
            className="home-feed-item"
            style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
          >
            <IssueRow issue={issue} accent={accentBy.get(issue.workspaceId)} />
          </li>
        ))}
      </ul>
      {all && total > issues.length ? (
        <p className="mt-2 px-3 text-xs text-faint">
          The {issues.length} due soonest; {total - issues.length} more are on your boards.
        </p>
      ) : null}
      {issues.length > SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((was) => !was)}
          className="mt-3 rounded-lg px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {all ? 'Show fewer' : `Show ${issues.length - SHOWN} more`}
        </button>
      ) : null}
    </>
  );
}

/** One issue, read at a glance and opened with one click. */
function IssueRow({ issue, accent }: { issue: AssignedIssue; accent: string | undefined }) {
  return (
    <Link
      href={`/workspaces/${issue.workspaceId}/issues/${issue.id}`}
      className="group flex items-start gap-3 rounded-xl px-3 py-3 transition-[background-color,transform] duration-200 hover:-translate-y-px hover:bg-surface/70 focus-visible:bg-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 active:translate-y-0"
    >
      <span
        aria-hidden="true"
        className="mt-1 h-9 w-1 shrink-0 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
        style={{ backgroundColor: accent ? `rgb(${accent})` : undefined }}
      />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15px] leading-snug text-content">{issue.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="font-mono text-faint">{issue.key}</span>
          <span className="truncate">{issue.workspaceName}</span>
          {issue.dueOn ? <DueChip dueOn={issue.dueOn} finished={false} /> : null}
        </span>
      </span>
      <span className="shrink-0 pt-0.5">
        <StatusBadge status={issue.status} />
      </span>
    </Link>
  );
}
