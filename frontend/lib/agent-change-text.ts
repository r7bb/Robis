/**
 * An agent's change in plain words, for the agents page (idea 6): what it
 * did, on which issue, from what to what, in the reader's language. Long
 * values (a description) are named rather than shown, as the issue has them.
 */

import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type IssuePriority,
  type IssueStatus,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
import { priorityLabel } from './priority-names.ts';
import { statusLabel } from './status-names.ts';

type Change = {
  agentName: string;
  entityType: 'issue' | 'comment';
  issueKey: string | null;
  field: string;
  before: unknown;
  after: unknown;
};

/** Each field by the words the issue's history uses for it. */
const FIELD_KEYS: Record<string, MessageKey> = {
  title: 'history.field.title',
  description: 'history.field.description',
  status: 'agentChange.theStatus',
  priority: 'history.field.priority',
  dueOn: 'history.field.dueOn',
  estimateMinutes: 'history.field.estimateMinutes',
  estimatePoints: 'history.field.estimateMinutes',
  parentId: 'history.field.parentId',
  assigneeId: 'history.field.assigneeId',
  labels: 'history.field.labelIds',
};

/** Fields kept by id: named, not spelled out, as the issue shows them. */
const BY_ID: ReadonlySet<string> = new Set(['description', 'parentId', 'assigneeId', 'labels']);

const isStatus = (value: string): value is IssueStatus =>
  (ISSUE_STATUSES as readonly string[]).includes(value);
const isPriority = (value: string): value is IssuePriority =>
  (ISSUE_PRIORITIES as readonly string[]).includes(value);

/** One value as a person reads it, or null when it is not worth spelling out. */
export function valueWords(field: string, value: unknown, locale: Locale = 'en'): string | null {
  if (value === null || value === undefined || value === '') {
    return translate(locale, 'agentChange.none');
  }
  if (Array.isArray(value) && value.length === 0) return translate(locale, 'agentChange.none');
  if (BY_ID.has(field)) return null;
  const text = String(value);
  if (field === 'status') return isStatus(text) ? statusLabel(text, locale) : text;
  if (field === 'priority') {
    return (isPriority(text) ? priorityLabel(text, locale) : text).toLocaleLowerCase(locale);
  }
  return field === 'title' ? `“${text.length > 60 ? `${text.slice(0, 57)}…` : text}”` : text;
}

/** The sentence: "Triage bot set the priority on REL-4 from none to high". */
export function describeAgentChange(change: Change, locale: Locale = 'en'): string {
  const agent = change.agentName;
  const issue = change.issueKey ?? translate(locale, 'agentChange.deletedIssue');
  if (change.entityType === 'comment') {
    return translate(locale, 'agentChange.commented', { agent, issue });
  }
  if (change.field === 'created') return translate(locale, 'agentChange.opened', { agent, issue });
  const key = FIELD_KEYS[change.field];
  const field = key ? translate(locale, key) : change.field;
  const from = valueWords(change.field, change.before, locale);
  const to = valueWords(change.field, change.after, locale);
  if (from === null || to === null) {
    return translate(locale, 'agentChange.changed', { agent, field, issue });
  }
  return translate(locale, 'agentChange.set', { agent, field, issue, from, to });
}
