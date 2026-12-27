'use client';

import type { IssuePriority, IssueStatus } from '@robis/shared';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  assigneeName,
  foldWarning,
  propertiesOpen,
  propertiesSummary,
  rememberPropertiesOpen,
} from './properties-summary.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

/**
 * An issue's properties folded into one line on a phone, so its words come
 * first: the line says what matters, and Details opens every row. The rows
 * stay mounted while folded, so the page's keys still reach them; L opens
 * the fold, since its labels need to be seen. The choice is kept on the device.
 */
export function PropertiesFold({
  folded,
  issue,
  members,
  children,
}: {
  /** Whether there is too little room for the rows; with room, they show as they are. */
  folded: boolean;
  issue: {
    status: IssueStatus;
    priority: IssuePriority;
    assigneeId: string | null;
    dueOn: string | null;
  };
  members: readonly { userId: string; name: string; timeOff?: readonly string[] }[] | undefined;
  children: ReactNode;
}) {
  const { locale } = useT();
  if (!folded) return <>{children}</>;
  return (
    <Fold
      summary={propertiesSummary(
        {
          status: issue.status,
          priority: issue.priority,
          assignee: assigneeName(issue.assigneeId, members, locale),
          dueOn: issue.dueOn,
          today: localToday(),
        },
        locale,
      )}
      warning={foldWarning(issue, members, locale)}
    >
      {children}
    </Fold>
  );
}

function Fold({
  summary,
  warning,
  children,
}: {
  summary: string;
  /** Said under the line while folded; open, the due row says it itself. */
  warning: string | null;
  children: ReactNode;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const rows = useId();
  useEffect(() => setOpen(propertiesOpen()), []);
  const choose = (next: boolean) => {
    setOpen(next);
    rememberPropertiesOpen(next);
  };
  useOnIssueKey('labels', () => choose(true));

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={rows}
        onClick={() => choose(!open)}
        className="flex min-h-11 w-full items-center gap-3 rounded px-2 text-left transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        <span className="min-w-0 flex-1 truncate text-sm text-content" title={summary}>
          {summary}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
          {open ? t('issue.hideDetails') : t('issue.details')}
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      {warning && !open ? <p className="px-2 pb-1 text-xs text-muted">{warning}</p> : null}
      <div id={rows} hidden={!open} className="pt-1">
        {children}
      </div>
    </>
  );
}
