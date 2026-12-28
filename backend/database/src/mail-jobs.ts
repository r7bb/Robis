import { currentTraceparent } from '@robis/telemetry';
import type { Executor } from './index.ts';
import { wakeWorkers } from './queue.ts';
import { jobs } from './schema.ts';

/**
 * Account mail, sent from the job queue.
 *
 * A job names the account and what to send, never the message itself. The
 * worker issues the token and builds the link at send time, so a reset link
 * is never written to the jobs table -- and so never left there in a dead
 * letter -- while tokens everywhere else are stored only as a hash.
 *
 * At most one is waiting per account and kind (`jobs_pending_mail_once`).
 * Asking again while one is queued, backing off or being sent adds nothing:
 * the waiting job will deliver a link, and a second send would only replace
 * that link with another and put two emails in the inbox.
 */
export const MAIL_PASSWORD_RESET_JOB = 'mail.password_reset';
export const MAIL_EMAIL_VERIFICATION_JOB = 'mail.email_verification';
export const MAIL_WORKSPACE_INVITATION_JOB = 'mail.workspace_invitation';
/** A link to finish signing up, for an address with no account. */
export const MAIL_SIGNUP_JOB = 'mail.signup';
/** For an address that already has one: a reminder, not a second account. */
export const MAIL_SIGNUP_EXISTING_JOB = 'mail.signup_existing';
/** One notification by email at once (C3): a mention. */
export const MAIL_NOTIFICATION_JOB = 'mail.notification';
/** One person's summary for one day (C3). */
export const MAIL_DIGEST_JOB = 'mail.digest';
/** A sign-in from a browser the account had not used (C4). */
export const MAIL_NEW_DEVICE_JOB = 'mail.new_device';
/** One person's Monday summary, if they asked for it. */
export const MAIL_WEEKLY_SUMMARY_JOB = 'mail.weekly_summary';
/** A personal access token of theirs stops within the week. */
export const MAIL_TOKEN_EXPIRY_JOB = 'mail.token_expiry';
/** How they sign in just changed: a password, two-factor, a passkey or a token. */
export const MAIL_ACCOUNT_CHANGE_JOB = 'mail.account_change';
/** A new address asked for: its link, there, and a warning to the old one. */
export const MAIL_EMAIL_CHANGE_JOB = 'mail.email_change';

export const MAIL_JOBS = [
  MAIL_PASSWORD_RESET_JOB,
  MAIL_EMAIL_VERIFICATION_JOB,
  MAIL_WORKSPACE_INVITATION_JOB,
  MAIL_SIGNUP_JOB,
  MAIL_SIGNUP_EXISTING_JOB,
  MAIL_NOTIFICATION_JOB,
  MAIL_DIGEST_JOB,
  MAIL_NEW_DEVICE_JOB,
  MAIL_WEEKLY_SUMMARY_JOB,
  MAIL_TOKEN_EXPIRY_JOB,
  MAIL_ACCOUNT_CHANGE_JOB,
  MAIL_EMAIL_CHANGE_JOB,
] as const;

/** A sign-up waiting for its link: the job names the row, never the address. */
export type SignupMailPayload = { signupId: string };

/** An invitation sent to an address: the job names the invitation only. */
export type InvitationMailPayload = { invitationId: string };

export type AccountMailPayload = { userId: string };

/** A notification to email now: the job names the row, never what it says. */
export type NotificationMailPayload = { notificationId: string };

/** A day's summary for one person: the day is a UTC date, `YYYY-MM-DD`. */
export type DigestMailPayload = { userId: string; day: string };
/** A week's summary for one person: the week is its Monday, a UTC date. */
export type WeeklySummaryMailPayload = { userId: string; week: string };
/** The token about to stop: its name, owner and day are read from it at send time. */
export type TokenExpiryMailPayload = { tokenId: string };
/**
 * A change to how an account signs in, as its trail recorded it: what, when,
 * and the name its owner gave a passkey or token. Never a secret.
 */
export type AccountChangeMailPayload = {
  userId: string;
  change: string;
  at: string;
  name: string | null;
};
/**
 * A change of address, by when it was asked for (`users.pending_email_at`):
 * never the address. A job for a request since replaced or cancelled sends
 * nothing, and each request gets its own job.
 */
export type EmailChangeMailPayload = { userId: string; askedAt: string };
/** The session the new browser started: its browser and time are read from it. */
export type NewDeviceMailPayload = { sessionId: string };

/**
 * Retries with backoff, then a dead letter: a dead provider is visible, not
 * silent. Ten attempts back off for about seventeen minutes in all, which
 * rides out a short provider outage; a reset link lives thirty.
 */
const MAIL_ATTEMPTS = 10;

async function queueAccountMail(db: Executor, kind: string, userId: string) {
  const payload: AccountMailPayload = { userId };
  await db
    .insert(jobs)
    // From this process's clock, as `enqueue` does: claiming compares against
    // the same clock, so a job is due the moment it is queued.
    .values({
      kind,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, kind);
}

export function queuePasswordResetMail(db: Executor, userId: string) {
  return queueAccountMail(db, MAIL_PASSWORD_RESET_JOB, userId);
}

/** Tell an account's owner about a sign-in from a new browser (C4). */
export async function queueNewDeviceMail(db: Executor, sessionId: string) {
  const payload: NewDeviceMailPayload = { sessionId };
  await db
    .insert(jobs)
    .values({
      kind: MAIL_NEW_DEVICE_JOB,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, MAIL_NEW_DEVICE_JOB);
}

/** Tell an account's owner how they sign in just changed, with a way back if it was not them. */
export async function queueAccountChangeMail(db: Executor, payload: AccountChangeMailPayload) {
  await db
    .insert(jobs)
    .values({
      kind: MAIL_ACCOUNT_CHANGE_JOB,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, MAIL_ACCOUNT_CHANGE_JOB);
}

/** Mail the link for a change of address, and warn the old one. */
export function queueEmailChangeMail(db: Executor, userId: string, askedAt: Date) {
  const payload: EmailChangeMailPayload = { userId, askedAt: askedAt.toISOString() };
  return queueMail(db, MAIL_EMAIL_CHANGE_JOB, payload);
}

/** Tell a token's owner it stops soon. */
export async function queueTokenExpiryMail(db: Executor, tokenId: string) {
  const payload: TokenExpiryMailPayload = { tokenId };
  await db
    .insert(jobs)
    .values({
      kind: MAIL_TOKEN_EXPIRY_JOB,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, MAIL_TOKEN_EXPIRY_JOB);
}

export function queueVerificationMail(db: Executor, userId: string) {
  return queueAccountMail(db, MAIL_EMAIL_VERIFICATION_JOB, userId);
}

/**
 * Tell an address it has been invited. Sent whether or not the address has
 * an account, with the same words either way, so the inviter cannot learn
 * which it was from whether mail went out.
 */
export async function queueInvitationMail(
  db: Executor,
  invitationId: string,
  runAt: Date = new Date(),
) {
  const payload: InvitationMailPayload = { invitationId };
  await db
    .insert(jobs)
    .values({
      kind: MAIL_WORKSPACE_INVITATION_JOB,
      payload: JSON.stringify(payload),
      // Later for a course's invitations past the day's mail budget.
      runAt,
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, MAIL_WORKSPACE_INVITATION_JOB);
}

/** Mail a link that finishes this sign-up. */
export async function queueSignupMail(db: Executor, signupId: string) {
  const payload: SignupMailPayload = { signupId };
  await db
    .insert(jobs)
    .values({
      kind: MAIL_SIGNUP_JOB,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, MAIL_SIGNUP_JOB);
}

/** Queue a mail job, at most one waiting for the same payload (`jobs_pending_mail_once`). */
async function queueMail(db: Executor, kind: string, payload: unknown) {
  await db
    .insert(jobs)
    .values({
      kind,
      payload: JSON.stringify(payload),
      runAt: new Date(),
      maxAttempts: MAIL_ATTEMPTS,
      traceParent: currentTraceparent(),
    })
    .onConflictDoNothing();
  await wakeWorkers(db, kind);
}

/** Email a notification now (C3), in the transaction that made it. */
export function queueNotificationMail(db: Executor, notificationId: string) {
  const payload: NotificationMailPayload = { notificationId };
  return queueMail(db, MAIL_NOTIFICATION_JOB, payload);
}

/** Send one person their summary for a day (C3). */
export function queueDigestMail(db: Executor, userId: string, day: string) {
  const payload: DigestMailPayload = { userId, day };
  return queueMail(db, MAIL_DIGEST_JOB, payload);
}

/** Send one person their summary for a week. */
export function queueWeeklySummaryMail(db: Executor, userId: string, week: string) {
  const payload: WeeklySummaryMailPayload = { userId, week };
  return queueMail(db, MAIL_WEEKLY_SUMMARY_JOB, payload);
}

/** Tell an account holder someone tried to sign up with their address. */
export function queueSignupExistingMail(db: Executor, userId: string) {
  return queueAccountMail(db, MAIL_SIGNUP_EXISTING_JOB, userId);
}
