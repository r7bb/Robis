/**
 * Honest usage counts (X5): which features a workspace uses, as one number
 * per feature per day, kept only where an owner turned it on. Never what
 * anything says, a title, a name, a user id, a network address or anything
 * about one person: a row is the workspace, the day, a feature from the
 * list below and how many times. The counts stay in this server's own
 * database; nothing is sent anywhere.
 *
 * A number below ten is never shown, to the workspace's owner or to the
 * people who run the server: none and nine read the same, "fewer than 10".
 * The server's report adds every opted in workspace together and never
 * breaks a figure down by workspace.
 */

/**
 * What is counted, once each. Adding one needs a migration too: the
 * table's check allows these names and no others, so no free text can
 * ever be stored in their place.
 */
export const USAGE_FEATURES = [
  'issue.created',
  'issue.moved',
  'comment.written',
  'document.created',
  'document.edited',
  'decision.proposed',
  'decision.decided',
  'meeting.planned',
  'meeting.notes_saved',
  'motion.moved',
  'retro.started',
  'checkin.answered',
  'handover.opened',
  'release.shipped',
  'automation.created',
  'discussion.started',
  'post.created',
  'story.posted',
  'chat.message_sent',
  'rewind.opened',
] as const;
export type UsageFeature = (typeof USAGE_FEATURES)[number];

/**
 * The features counted from the audit trail, by the event that records
 * them: counted in the same transaction as the event, so a change that
 * did not happen is never counted. The two left out (a chat message and
 * opening Rewind) are not audited, and are counted by their routes.
 */
export const USAGE_FROM_AUDIT: Readonly<Record<string, UsageFeature>> = {
  'issue.created': 'issue.created',
  'issue.status_changed': 'issue.moved',
  'comment.created': 'comment.written',
  'document.created': 'document.created',
  'document.updated': 'document.edited',
  'decision.proposed': 'decision.proposed',
  'decision.decided': 'decision.decided',
  'meeting.created': 'meeting.planned',
  'meeting.notes_saved': 'meeting.notes_saved',
  'motion.moved': 'motion.moved',
  'retro.started': 'retro.started',
  'checkin.answered': 'checkin.answered',
  'handover.opened': 'handover.opened',
  'release.shipped': 'release.shipped',
  'automation.created': 'automation.created',
  'space.thread_created': 'discussion.started',
  'post.created': 'post.created',
  'story.added': 'story.posted',
};

/** The feature an audit event counts toward, or null for one that counts toward none. */
export function usageFeatureOfAudit(eventType: string): UsageFeature | null {
  return Object.hasOwn(USAGE_FROM_AUDIT, eventType) ? USAGE_FROM_AUDIT[eventType]! : null;
}

/** Below this, a count is shown only as "fewer than 10". */
export const USAGE_MIN_SHOWN = 10;

/** How many days back the owner's view and the server's report add up. */
export const USAGE_REPORT_DAYS = 30;

/** Counts older than this many months are deleted by the worker's hourly cleanup. */
export const USAGE_RETENTION_MONTHS = 13;

/**
 * One figure as it may be shown: the number at ten or over, and below
 * that no number at all. The database applies the same rule before a
 * figure leaves it; this is the shape it arrives in.
 */
export type ShownUsage = { count: number | null; fewerThanTen: boolean };

/** A figure the database already held back (null) or let through, as shown. */
export function shownUsage(count: number | null): ShownUsage {
  return count !== null && count >= USAGE_MIN_SHOWN
    ? { count, fewerThanTen: false }
    : { count: null, fewerThanTen: true };
}

/** The period the views add up, as days (UTC): the last `USAGE_REPORT_DAYS`, today included. */
export function usagePeriod(now: Date): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - (USAGE_REPORT_DAYS - 1) * 24 * 60 * 60 * 1000);
  return { from: start.toISOString().slice(0, 10), to };
}
