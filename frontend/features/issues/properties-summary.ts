import type { IssuePriority, IssueStatus } from '@robis/shared';
import { isClosed } from '@robis/shared';
import { describeDue } from '../../lib/due-date.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { priorityLabel } from '../../lib/priority-names.ts';
import { statusLabel } from '../../lib/status-names.ts';
import { awayOnDueLine } from '../../lib/time-off.ts';

/**
 * Below this width an issue's properties stand one to a line and fill a
 * phone's first screen, so they fold into one line above the description.
 * It matches where they go two to a line (TWO_UP_FROM on the issue page).
 */
export const FOLD_PROPERTIES_BELOW = 544;

/** The folded properties in a line: "In progress · Urgent · Visitor · Due today". No React. */
export function propertiesSummary(
  issue: {
    status: IssueStatus;
    priority: IssuePriority;
    assignee: string | null;
    dueOn: string | null;
    today: string;
  },
  locale: Locale = 'en',
): string {
  const priority = issue.priority === 'NONE' ? null : priorityLabel(issue.priority, locale);
  const due = issue.dueOn
    ? describeDue(issue.dueOn, issue.today, isClosed(issue.status)).text
    : null;
  const assignee = issue.assignee ?? translate(locale, 'issue.unassigned');
  return [statusLabel(issue.status, locale), priority, assignee, due]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/** Who has it, by name; "Assigned" while the members are still on their way. */
export function assigneeName(
  assigneeId: string | null,
  members: readonly { userId: string; name: string }[] | undefined,
  locale: Locale = 'en',
): string | null {
  if (!assigneeId) return null;
  return (
    members?.find((member) => member.userId === assigneeId)?.name ??
    translate(locale, 'issue.assigned')
  );
}

/**
 * What the folded line must not hide: an open issue's assignee away on the
 * day it is due, as the due row says it. Null when there is nothing to say.
 */
export function foldWarning(
  issue: { status: IssueStatus; assigneeId: string | null; dueOn: string | null },
  members: readonly { userId: string; name: string; timeOff?: readonly string[] }[] | undefined,
  locale: Locale = 'en',
): string | null {
  if (isClosed(issue.status)) return null;
  const assignee = members?.find((member) => member.userId === issue.assigneeId);
  return awayOnDueLine(assignee, issue.dueOn, locale);
}

const OPEN_KEY = 'robis.issue-properties-open';

/** Whether this device last left the folded properties open. */
export function propertiesOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remember the choice, so the next issue opens the same way. */
export function rememberPropertiesOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  } catch {
    // Private mode: each issue opens folded.
  }
}
