import {
  APPROVAL_REASON,
  AUTO_CLOSE_REASON,
  ISSUE_STATUSES,
  type IssueStatus,
} from '@robis/shared';
import { FOLD_GAP_MS } from '../../lib/activity-folds.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { statusLabel } from '../../lib/status-names.ts';

/**
 * An issue's history in words: what each recorded change did, as the line
 * after a person's name ("Ada moved it from To do to In progress"). Built
 * from what the audit trail keeps: which fields changed, and for a move,
 * the columns either side. No React here, so it is tested on its own.
 */

export type HistoryEvent = {
  eventType: string;
  from: string | null;
  to: string | null;
  fields: readonly string[];
  /**
   * For a move into one of its board's own statuses, that one's name as it
   * was then; null for a category's own.
   */
  state?: string | null;
  /** Why Robis made a change of its own, when it says (`untouched` for auto-close). */
  reason?: string | null;
  /** For an auto-close: after how many days left untouched. */
  afterDays?: number | null;
  /** For one of its board's own fields set or cleared: its name as it was then. */
  field?: string | null;
  /** That field's kind. */
  fieldKind?: string | null;
  /** What it was set to in words, for a choice, a number or a day. */
  value?: string | null;
  /** For a change of type: its name then, and the one it had; null for none. */
  type?: string | null;
  fromType?: string | null;
};

/** Fields by the words people use; the board order is said apart, as it is not news. */
const FIELD_WORDS: Readonly<Record<string, MessageKey>> = {
  title: 'history.field.title',
  description: 'history.field.description',
  priority: 'history.field.priority',
  assigneeId: 'history.field.assigneeId',
  dueOn: 'history.field.dueOn',
  estimateMinutes: 'history.field.estimateMinutes',
  estimatePoints: 'history.field.estimateMinutes',
  cycleId: 'history.field.cycleId',
  milestoneId: 'history.field.milestoneId',
  releaseId: 'history.field.releaseId',
  parentId: 'history.field.parentId',
  labelIds: 'history.field.labelIds',
  stateId: 'history.field.stateId',
  typeId: 'history.field.typeId',
};

const isStatus = (value: string | null): value is IssueStatus =>
  value !== null && (ISSUE_STATUSES as readonly string[]).includes(value);

/** "a", "a and b", "a, b and c". */
function listed(words: readonly string[], locale: Locale): string {
  if (words.length <= 1) return words[0] ?? '';
  return translate(locale, 'history.listAnd', {
    first: words.slice(0, -1).join(', '),
    last: words.at(-1) ?? '',
  });
}

function edited(fields: readonly string[], locale: Locale): string {
  const words = fields.flatMap((field) =>
    Object.hasOwn(FIELD_WORDS, field) ? [translate(locale, FIELD_WORDS[field] as MessageKey)] : [],
  );
  if (words.length > 0)
    return translate(locale, 'history.changed', { fields: listed(words, locale) });
  if (fields.length > 0 && fields.every((field) => field === 'position')) {
    return translate(locale, 'history.movedOnBoard');
  }
  return translate(locale, 'history.edited');
}

/**
 * A move between its board's own statuses inside one category: "moved it
 * to In design", or back to the category's own by its name. Null for any
 * other edit.
 */
function movedWithin(event: HistoryEvent, locale: Locale): string | null {
  if (!event.fields.includes('stateId')) return null;
  const to = event.state ?? (isStatus(event.to) ? statusLabel(event.to, locale) : null);
  return to ? translate(locale, 'history.movedTo', { to }) : null;
}

/**
 * A change of type alone, by name: "changed the type from Bug to Feature",
 * "set the type to Bug", "took the type off". Null for any other edit, or
 * one recorded before types were named.
 */
function typeChanged(event: HistoryEvent, locale: Locale): string | null {
  if (event.fields.length !== 1 || event.fields[0] !== 'typeId') return null;
  const { type, fromType } = event;
  if (type && fromType)
    return translate(locale, 'history.typeChanged', { from: fromType, to: type });
  if (type) return translate(locale, 'history.typeSet', { type });
  return fromType ? translate(locale, 'history.typeCleared', { type: fromType }) : null;
}

/**
 * One of its board's own fields set: "set Customer tier to Gold", "ticked
 * Signed off", or for a person, text or a link only "changed Owner".
 */
function fieldSet(event: HistoryEvent, locale: Locale): string {
  const field = event.field;
  if (!field) return translate(locale, 'history.changedIssue');
  if (event.fieldKind === 'checkbox') return translate(locale, 'history.fieldTicked', { field });
  return event.value
    ? translate(locale, 'history.fieldSet', { field, value: event.value })
    : translate(locale, 'history.fieldChanged', { field });
}

export function historyLine(event: HistoryEvent, locale: Locale = 'en'): string {
  switch (event.eventType) {
    case 'issue.field_set':
      return fieldSet(event, locale);
    case 'issue.field_cleared':
      return event.field
        ? translate(locale, 'history.fieldCleared', { field: event.field })
        : translate(locale, 'history.changedIssue');
    case 'issue.created':
      return translate(locale, 'history.created');
    case 'issue.status_changed':
      if (event.reason === AUTO_CLOSE_REASON && event.afterDays) {
        return translate(locale, 'history.closedUntouched', { days: event.afterDays });
      }
      if (event.reason === APPROVAL_REASON) return translate(locale, 'history.awaitingApproval');
      return isStatus(event.from) && isStatus(event.to)
        ? translate(locale, 'history.movedFromTo', {
            from: statusLabel(event.from, locale),
            to: event.state ?? statusLabel(event.to, locale),
          })
        : translate(locale, 'history.moved');
    case 'issue.updated':
      return (
        movedWithin(event, locale) ?? typeChanged(event, locale) ?? edited(event.fields, locale)
      );
    case 'comment.created':
      return translate(locale, 'history.commented');
    case 'comment.edited':
      return translate(locale, 'history.editedComment');
    case 'comment.deleted':
      return translate(locale, 'history.deletedComment');
    case 'issue.marked_duplicate':
    case 'issue.triage_duplicate':
      return translate(locale, 'history.markedDuplicate');
    case 'issue.unmarked_duplicate':
      return translate(locale, 'history.unmarkedDuplicate');
    case 'issue.duplicate_added':
      return translate(locale, 'history.duplicateAdded');
    case 'issue.duplicate_removed':
      return translate(locale, 'history.duplicateRemoved');
    case 'issue.approved':
      return translate(locale, 'history.approved');
    case 'issue.sent_back':
      return translate(locale, 'history.sentBack');
    default:
      return translate(locale, 'history.changedIssue');
  }
}

/** A change as the history lists it: the event, who made it and when. */
export type HistoryChange = HistoryEvent & {
  seq: number;
  at: Date | string;
  actorName: string | null;
  actorKind: string;
};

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

function foldedMove(fold: HistoryFold, locale: Locale): string {
  const { from } = fold.oldest;
  const { to, state } = fold.newest;
  const count = fold.count;
  if (!isStatus(from) || !isStatus(to)) return translate(locale, 'history.movedTimes', { count });
  // Left in one of its board's own statuses, it is named by that one.
  const last = state ?? statusLabel(to, locale);
  return from === to
    ? translate(locale, 'history.movedLeft', { count, status: last })
    : translate(locale, 'history.movedFromToIn', {
        count,
        from: statusLabel(from, locale),
        to: last,
      });
}

/** The line after the person's name for a fold; a lone change reads as `historyLine` has it. */
export function foldLine(fold: HistoryFold, locale: Locale = 'en'): string {
  if (fold.count === 1) return historyLine(fold.newest, locale);
  if (fold.newest.eventType === 'issue.status_changed') return foldedMove(fold, locale);
  return translate(locale, 'history.inEdits', {
    line: edited(fold.fields, locale),
    count: fold.count,
  });
}

/** When a line happened, as `format` writes a time: a fold gives its span, unless both ends read alike. */
export function foldSpan(
  fold: HistoryFold,
  format: (at: Date | string) => string,
  locale: Locale = 'en',
): string {
  const newest = format(fold.newest.at);
  const oldest = format(fold.oldest.at);
  return oldest === newest
    ? newest
    : translate(locale, 'history.span', { from: oldest, to: newest });
}
