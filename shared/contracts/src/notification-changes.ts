/**
 * Every `change` a notification's payload may carry. The notifications
 * list is checked against this on the way out, so a sender using a word
 * not named here would break the whole list: each sender types its word
 * as a `NotificationChange`, and a new one is added here first.
 */
export const NOTIFICATION_CHANGES = [
  // Meetings (C3) and "Find a time" polls.
  'moved',
  'changed',
  'canceled',
  'poll',
  'scheduled',
  // Triage.
  'accepted',
  'declined',
  'duplicate',
  // Decisions followed, and the team charter.
  'superseded',
  'reversed',
  'chosen',
  // Reimbursement requests (organization mode).
  'waiting',
  'approved',
  'to_pay',
  'sent_back',
  'paid',
  // A sign-up sheet's reminder the day before.
  'tomorrow',
] as const;

export type NotificationChange = (typeof NOTIFICATION_CHANGES)[number];
