import { ISSUE_STATUSES, type IssueStatus } from '@robis/shared';
import { STATUS_NAMES } from '../../lib/status-names.ts';

/**
 * An issue's history in words: what each recorded change did, as the line
 * after a person's name ("Ada moved it from Todo to In Progress"). Built
 * from what the audit trail keeps: which fields changed, and for a move,
 * the columns either side. No React here, so it is tested on its own.
 */

export type HistoryEvent = {
  eventType: string;
  from: string | null;
  to: string | null;
  fields: readonly string[];
};

/** Fields by the words people use; the board order is said apart, as it is not news. */
const FIELD_WORDS: Record<string, string> = {
  title: 'the title',
  description: 'the description',
  priority: 'the priority',
  assigneeId: 'the assignee',
  dueOn: 'the due date',
  estimateMinutes: 'the estimate',
  cycleId: 'the cycle',
  releaseId: 'the release',
  parentId: 'the parent issue',
  labelIds: 'the labels',
};

const isStatus = (value: string | null): value is IssueStatus =>
  value !== null && (ISSUE_STATUSES as readonly string[]).includes(value);

/** "a", "a and b", "a, b and c". */
function listed(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function edited(fields: readonly string[]): string {
  const words = fields.flatMap((field) => FIELD_WORDS[field] ?? []);
  if (words.length > 0) return `changed ${listed(words)}`;
  if (fields.length > 0 && fields.every((field) => field === 'position')) {
    return 'moved it on the board';
  }
  return 'edited the issue';
}

export function historyLine(event: HistoryEvent): string {
  switch (event.eventType) {
    case 'issue.created':
      return 'created the issue';
    case 'issue.status_changed':
      return isStatus(event.from) && isStatus(event.to)
        ? `moved it from ${STATUS_NAMES[event.from]} to ${STATUS_NAMES[event.to]}`
        : 'moved it';
    case 'issue.updated':
      return edited(event.fields);
    case 'comment.created':
      return 'commented';
    case 'comment.edited':
      return 'edited a comment';
    case 'comment.deleted':
      return 'deleted a comment';
    default:
      return 'changed the issue';
  }
}
