/**
 * A project's public request form: people without an account send a
 * request into the project's triage through a link its admins share. The
 * rules here are shared by the API, which enforces them, and the page,
 * which says them before sending.
 */

/** The form's heading, as an admin writes it. */
export const REQUEST_FORM_TITLE_MAX = 80;
/** A few lines above the form, as an admin writes them. */
export const REQUEST_FORM_INTRO_MAX = 500;
/** A request's title: the issue's own limit. */
export const REQUEST_TITLE_MAX = 200;
/** A request's details. */
export const REQUEST_DETAILS_MAX = 5000;
/** The longest an email address can be. */
export const REQUEST_EMAIL_MAX = 254;
/**
 * Sooner than this after the page loaded, a request is taken for a script's:
 * nobody reads a form and types a title in under three seconds.
 */
export const REQUEST_FILL_MS_MIN = 3000;

/** The heading a new form starts with, until an admin changes it. */
export const REQUEST_FORM_DEFAULT_TITLE = 'Send us a request';

/** The line under every request's details, saying where it came from. */
export const REQUEST_FORM_FOOTER = 'Sent through the request form';

/** Where the form lives on the web app, for a token. */
export function requestFormPath(token: string): string {
  return `/r/${token}`;
}

/**
 * Whether a request reads as a script's rather than a person's: the hidden
 * field filled in, or sent sooner than a person could, or with no sensible
 * start time at all. Such a request is answered as if it went through, and
 * nothing is kept.
 */
export function looksAutomated(
  sent: { website?: string | undefined; startedAt: number },
  now: number,
): boolean {
  if (typeof sent.website === 'string' && sent.website !== '') return true;
  if (!Number.isFinite(sent.startedAt)) return true;
  return now - sent.startedAt < REQUEST_FILL_MS_MIN;
}

/**
 * The issue's description for a request: what they wrote, then a line
 * saying it came through the form, and the address to reply to if they
 * gave one. Plain text, never read as markup.
 */
export function requestDescription(details: string, email?: string | null): string {
  const footer = email ? `${REQUEST_FORM_FOOTER}\nReply to: ${email}` : REQUEST_FORM_FOOTER;
  const body = details.trim();
  return body ? `${body}\n\n${footer}` : footer;
}
