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
  // Written resolutions (organization mode): one opened for your seat, a day
  // before it closes while your seat has not answered, and how it ended.
  'resolution_open',
  'resolution_closing',
  'resolution_passed',
  'resolution_failed',
  'resolution_lapsed',
  // Read and confirm: asked to confirm you have read a document, and reminded.
  'confirm_asked',
  'confirm_reminder',
  // The risk register: someone made you the owner of a risk.
  'risk_owner',
  // Surveys: asked to answer one, and reminded.
  'survey_open',
  'survey_reminder',
  // The register of delegated authority: a delegation made to you or your seat.
  'delegation_to_you',
  // A meeting's papers sent to the people asked, with how many they may read.
  'papers_sent',
  // A presenter reminded, the day before a meeting's papers deadline, that
  // their agenda item still waits for its paper.
  'paper_due',
  // A meeting's organiser told that a presenter added the paper for their item.
  'paper_added',
  // The people asked told that a paper changed since the papers were sent.
  'paper_changed',
] as const;

export type NotificationChange = (typeof NOTIFICATION_CHANGES)[number];
