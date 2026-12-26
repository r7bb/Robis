import { REQUEST_DETAILS_MAX, REQUEST_EMAIL_MAX, REQUEST_TITLE_MAX } from '@robis/shared';

/**
 * The public request form's own checks, said before anything is sent: the
 * API checks the same again. Plain words, as the people filling it in may
 * never have used Robis.
 */

export type RequestFields = { title: string; details: string; email: string };
export type FieldErrors = Partial<Record<keyof RequestFields, string>>;

/** Enough of an address to be worth sending: the API checks it fully. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const counted = (n: number) => n.toLocaleString('en-GB');

/** What is wrong with each field, if anything; an empty object when all is well. */
export function requestFieldErrors(fields: RequestFields): FieldErrors {
  const errors: FieldErrors = {};
  const title = fields.title.trim();
  if (!title) errors.title = 'Give your request a title.';
  else if (title.length > REQUEST_TITLE_MAX) {
    errors.title = `Keep the title to ${counted(REQUEST_TITLE_MAX)} characters.`;
  }
  if (fields.details.trim().length > REQUEST_DETAILS_MAX) {
    errors.details = `Keep the details to ${counted(REQUEST_DETAILS_MAX)} characters.`;
  }
  const email = fields.email.trim();
  if (email && (email.length > REQUEST_EMAIL_MAX || !EMAIL_SHAPE.test(email))) {
    errors.email = 'That doesn’t look like an email address. Check it, or leave it empty.';
  }
  return errors;
}

/** What is sent: the fields as typed, without those left empty. */
export function requestBody(
  fields: RequestFields,
  extra: { website: string; startedAt: number },
): { title: string; details?: string; email?: string; website?: string; startedAt: number } {
  const details = fields.details.trim();
  const email = fields.email.trim();
  return {
    title: fields.title.trim(),
    ...(details ? { details } : {}),
    ...(email ? { email } : {}),
    ...(extra.website ? { website: extra.website } : {}),
    startedAt: extra.startedAt,
  };
}

/** Why a request did not go, from the API's answer (null when it was never reached). */
export function sendFailure(status: number | null): string {
  if (status === 429) return 'A lot of requests have come in just now. Try again in a few minutes.';
  if (status === 404)
    return 'This form is closed now. Ask whoever shared it with you for a new link.';
  if (status === 400)
    return 'Something in the form isn’t right. Check what you wrote and try again.';
  return 'Your request couldn’t be sent. Check your connection and try again.';
}
