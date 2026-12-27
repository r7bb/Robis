/**
 * Mail Robis stops sending to an address (bounces and complaints).
 *
 * The mail provider (Brevo, through its transactional webhook) says when
 * mail to an address could not be delivered for good, or was marked as
 * spam. Robis then stops mailing that address until its owner asks for mail
 * again from their account page, or opens a link mailed to it. A soft
 * bounce (a full mailbox, a server down for a while) stops nothing: the
 * next mail may well arrive.
 */

/** The provider's events that stop mail to an address, by their own names. */
export const MAIL_STOP_REASONS = ['hard_bounce', 'invalid_email', 'blocked', 'spam'] as const;
export type MailStopReason = (typeof MAIL_STOP_REASONS)[number];

const STOPS: ReadonlySet<string> = new Set(MAIL_STOP_REASONS);

/**
 * Whether an event from the provider stops mail, and why: one of the four
 * above, or null for every other event (delivered, opened, a soft bounce,
 * one never heard of), which is taken and ignored.
 */
export function mailStopReasonOf(event: string): MailStopReason | null {
  const name = event.trim().toLowerCase();
  return STOPS.has(name) ? (name as MailStopReason) : null;
}

/** Whether a stop was a complaint (marked as spam) rather than mail that could not arrive. */
export function isComplaint(reason: MailStopReason): boolean {
  return reason === 'spam';
}
