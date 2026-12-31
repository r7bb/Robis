export const ISSUE_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELED'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/**
 * Finished with: done, or cancelled. The one rule for "still open" that the
 * board, notices, counts, forecasts and Sapha all read, so a new status is
 * placed once (the database's SQL list, `closedStatusList`, is built from it).
 */
export const CLOSED_STATUSES = ['DONE', 'CANCELED'] as const satisfies readonly IssueStatus[];

/** Whether an issue in this status is finished with. */
export function isClosed(status: string | null | undefined): boolean {
  return (CLOSED_STATUSES as readonly (string | null | undefined)[]).includes(status);
}

export const ISSUE_PRIORITIES = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number];

/** Board columns, in display order. Canceled issues are hidden from the board. */
export const BOARD_COLUMNS: readonly IssueStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

/**
 * What an account is (B5): a person, or an agent an admin added to a
 * workspace. Agents act only through tokens, never sign in, and are marked
 * wherever they appear.
 */
export const USER_KINDS = ['human', 'agent'] as const;
export type UserKind = (typeof USER_KINDS)[number];

/**
 * The job that has a workspace's triage agent look at a new issue (B5): it
 * comments suggested duplicates and a priority, and changes nothing.
 */
export const TRIAGE_JOB = 'agent.triage';
export type TriageJob = { workspaceId: string; issueId: string };

/**
 * Label colours (C1): a fixed palette, so every label is readable on every
 * theme and no one can pick a colour that hides its text.
 */
export const LABEL_COLOURS = ['slate', 'sky', 'emerald', 'amber', 'rose', 'violet'] as const;
export type LabelColour = (typeof LABEL_COLOURS)[number];

/**
 * What someone can be told about (C3), each switched on or off by channel.
 * An invitation is not here: it is always shown, being the way in.
 */
/** What a document holds: words, or a whiteboard of shapes; the same live sync either way. */
export const DOCUMENT_KINDS = ['text', 'whiteboard'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const NOTIFICATION_KINDS = [
  'mention',
  'assignment',
  'issue_comment',
  'meeting',
  'meeting_soon',
  'nudge',
  'space_reply',
  'space_answer',
  'space_duplicate',
  'cycle_ending',
  'release_due',
  'triage_outcome',
  'triage_arrival',
  'story_reply',
  'issue_due',
  'issue_target',
  'issue_unblocked',
  'issue_blocked',
  'board_issue',
  'document_comment',
  'ask',
  'direct_message',
  'proposal',
  'review_chase',
  'update_draft',
  'approval_asked',
  'decision_revisit',
  'decision_replaced',
  'checkin_open',
  'charter',
  'reimbursement',
  'signup_sheet',
  'document_confirm',
  'risk',
  'survey',
  'delegation',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/**
 * Kinds that matter only in the moment, never sent by email: a meeting
 * starting in ten minutes is no news in the next day's summary. They
 * still reach the inbox and, where it is on, a device.
 */
export const UNMAILED_KINDS: ReadonlySet<NotificationKind> = new Set(['meeting_soon']);

/**
 * What an email's unsubscribe link can stop: a notification kind's email,
 * or the Monday summary, which is email only and off until asked for.
 */
export const UNSUBSCRIBE_KINDS = [...NOTIFICATION_KINDS, 'weekly_summary'] as const;
export type UnsubscribeKind = (typeof UNSUBSCRIBE_KINDS)[number];

/** Where a notification can reach someone (C3). */
export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
