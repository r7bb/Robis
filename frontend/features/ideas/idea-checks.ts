import { IDEA_DETAILS_MAX, IDEA_TITLE_MAX, REQUEST_EMAIL_MAX } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The feedback page's own checks and its browser's votes. The checks are
 * said before anything is sent; the API checks the same again. The votes
 * this browser cast are remembered here only so its buttons show them: the
 * API keeps a salted hash of the token, never the token itself.
 */

export type IdeaFields = { title: string; details: string; email: string };
export type IdeaErrors = Partial<Record<keyof IdeaFields, MessageKey>>;

/** Enough of an address to be worth sending: the API checks it fully. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with each field, as a message key; an empty object when all is well. */
export function ideaFieldErrors(fields: IdeaFields): IdeaErrors {
  const errors: IdeaErrors = {};
  const title = fields.title.trim();
  if (!title) errors.title = 'ideasPage.titleMissing';
  else if (title.length > IDEA_TITLE_MAX) errors.title = 'ideasPage.titleLong';
  if (fields.details.trim().length > IDEA_DETAILS_MAX) errors.details = 'ideasPage.detailsLong';
  const email = fields.email.trim();
  if (email && (email.length > REQUEST_EMAIL_MAX || !EMAIL_SHAPE.test(email))) {
    errors.email = 'ideasPage.emailBad';
  }
  return errors;
}

/** What is sent: the fields as typed, without those left empty. */
export function ideaBody(
  fields: IdeaFields,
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

/** Why something did not go, from the API's answer (null when it was never reached). */
export function ideaFailure(status: number | null): MessageKey {
  if (status === 429) return 'ideasPage.busy';
  if (status === 404) return 'ideasPage.closed';
  if (status === 400) return 'ideasPage.invalid';
  return 'ideasPage.offline';
}

/** Where this browser keeps its voting token and the ideas it voted for. */
export const VOTER_KEY = 'robis-idea-voter';
export const VOTED_KEY = 'robis-idea-votes';
/** The most votes remembered: the oldest are forgotten first. */
export const VOTED_KEPT = 500;

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes as base64url, the shape the API takes. */
export function voterTokenFrom(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** The stored token if it is one, else null, so a fresh one is made. */
export function storedVoter(raw: string | null): string | null {
  return raw && TOKEN_SHAPE.test(raw) ? raw : null;
}

/** The ids this browser voted for, from what it stored; anything else is dropped. */
export function votedIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(-VOTED_KEPT)
      : [];
  } catch {
    return [];
  }
}

/** The list with this idea's vote added or taken off: a new list, newest last, kept short. */
export function withVote(ids: readonly string[], ideaId: string, voted: boolean): string[] {
  const others = ids.filter((id) => id !== ideaId);
  return (voted ? [...others, ideaId] : others).slice(-VOTED_KEPT);
}
