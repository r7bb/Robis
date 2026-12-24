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

/** A change as the history lists it: the event, who made it and when. */
export type HistoryChange = HistoryEvent & {
  seq: number;
  at: Date | string;
  actorName: string | null;
  actorKind: string;
};

/** Changes this close together, by one hand and of one kind, read as one line. */
const FOLD_GAP_MS = 10 * 60_000;

/** The kinds a burst folds; comments stay one to a line, as each says something. */
const FOLDS = new Set(['issue.updated', 'issue.status_changed']);

/** A run of changes read as one line: the newest gives the time, the oldest where it began. */
export type HistoryFold = {
  newest: HistoryChange;
  oldest: HistoryChange;
  count: number;
  /** Every field the run changed, the earliest first. */
  fields: readonly string[];
};

const time = (change: HistoryChange) => new Date(change.at).getTime();

function joins(run: HistoryFold, next: HistoryChange): boolean {
  const last = run.oldest;
  return (
    FOLDS.has(next.eventType) &&
    next.eventType === last.eventType &&
    next.actorKind === last.actorKind &&
    next.actorName === last.actorName &&
    time(last) - time(next) <= FOLD_GAP_MS
  );
}

/**
 * Folds an issue's history, newest first as it is read, so a burst of edits
 * or moves by one person reads as one line instead of a stack of near
 * copies. Only neighbours fold, each within ten minutes of the next.
 */
export function foldHistory(changes: readonly HistoryChange[]): HistoryFold[] {
  const folds: HistoryFold[] = [];
  for (const change of changes) {
    const run = folds.at(-1);
    if (run && joins(run, change)) {
      const fields = [...new Set([...change.fields, ...run.fields])];
      folds[folds.length - 1] = { ...run, oldest: change, count: run.count + 1, fields };
    } else {
      folds.push({ newest: change, oldest: change, count: 1, fields: change.fields });
    }
  }
  return folds;
}

function foldedMove(fold: HistoryFold): string {
  const { from } = fold.oldest;
  const { to } = fold.newest;
  if (!isStatus(from) || !isStatus(to)) return `moved it ${fold.count} times`;
  return from === to
    ? `moved it ${fold.count} times and left it in ${STATUS_NAMES[to]}`
    : `moved it from ${STATUS_NAMES[from]} to ${STATUS_NAMES[to]} in ${fold.count} moves`;
}

/** The line after the person's name for a fold; a lone change reads as `historyLine` has it. */
export function foldLine(fold: HistoryFold): string {
  if (fold.count === 1) return historyLine(fold.newest);
  if (fold.newest.eventType === 'issue.status_changed') return foldedMove(fold);
  return `${edited(fold.fields)} in ${fold.count} edits`;
}

/** When a line happened, as `format` writes a time: a fold gives its span, unless both ends read alike. */
export function foldSpan(fold: HistoryFold, format: (at: Date | string) => string): string {
  const newest = format(fold.newest.at);
  const oldest = format(fold.oldest.at);
  return oldest === newest ? newest : `${oldest} to ${newest}`;
}
