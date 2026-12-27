import {
  hasMailAddress,
  IDEA_DETAILS_MAX,
  IDEA_PASS_LIFETIME_MS,
  IDEA_PASS_WAIT_MS,
  IDEA_TITLE_MAX,
  IDEA_VOTER_PASS,
  REQUEST_EMAIL_MAX,
} from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The feedback page's own checks and its browser's votes. The checks are
 * said before anything is sent; the API checks the same again. The pass
 * the API gave this browser to vote with is kept here and reused, so the
 * browser stays one voter; the votes it cast are remembered only so its
 * buttons show them. The API keeps a salted hash of the pass's voter,
 * never the pass.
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
  else if (hasMailAddress(title)) errors.title = 'ideasPage.emailInIdea';
  const details = fields.details.trim();
  if (details.length > IDEA_DETAILS_MAX) errors.details = 'ideasPage.detailsLong';
  else if (hasMailAddress(details)) errors.details = 'ideasPage.emailInIdea';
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

/** Why a vote did not go: the pass's own reasons first, then the API's answer. */
export function voteFailure(status: number | null, code: string | null): MessageKey {
  if (code === 'voter_pass_new') return 'ideasPage.passWait';
  if (code === 'voter_pass_bad') return 'ideasPage.passRenewed';
  return ideaFailure(status);
}

/** Where this browser keeps its voting passes, one per page, and the ideas it voted for. */
export const PASSES_KEY = 'robis-idea-passes';
export const VOTED_KEY = 'robis-idea-votes';
/** The most votes remembered: the oldest are forgotten first. */
export const VOTED_KEPT = 500;
/** The most pages a browser keeps a pass for: the oldest are forgotten first. */
export const PASSES_KEPT = 20;
/** How long before a pass's day is up the browser asks for the next, so it never runs out mid-visit. */
const RENEW_EARLY_MS = 60 * 60_000;
/** A little more than the API asks, for the time the pass took to arrive. */
const WAIT_SLACK_MS = 500;

/** A pass as this browser keeps it: the pass and when it came, by this browser's clock. */
export type StoredPass = { pass: string; at: number };

const isStoredPass = (value: unknown): value is StoredPass =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as StoredPass).pass === 'string' &&
  IDEA_VOTER_PASS.test((value as StoredPass).pass) &&
  typeof (value as StoredPass).at === 'number' &&
  Number.isFinite((value as StoredPass).at);

/** The passes this browser keeps, by page, from what it stored; anything else is dropped. */
export function passesFrom(raw: string | null): Record<string, StoredPass> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isStoredPass(value)));
  } catch {
    return {};
  }
}

/** The passes with this page's set: a new map, the page last, only the newest few pages kept. */
export function withPass(
  passes: Readonly<Record<string, StoredPass>>,
  page: string,
  entry: StoredPass,
): Record<string, StoredPass> {
  const others = Object.entries(passes).filter(([key]) => key !== page);
  return Object.fromEntries([...others, [page, entry] as const].slice(-PASSES_KEPT));
}

/**
 * What to do about this page's pass: ask for one when there is none, ask
 * for the next (handing this one on) near the end of its day or when the
 * clock went back, else use it.
 */
export function passNeed(entry: StoredPass | undefined, now: number): 'fetch' | 'renew' | 'ready' {
  if (!entry) return 'fetch';
  const age = now - entry.at;
  if (age < 0 || age > IDEA_PASS_LIFETIME_MS - RENEW_EARLY_MS) return 'renew';
  return 'ready';
}

/** How long to wait before a pass can vote: a new one waits a few seconds, an older one not at all. */
export function passWait(entry: StoredPass, now: number): number {
  return Math.max(0, entry.at + IDEA_PASS_WAIT_MS + WAIT_SLACK_MS - now);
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
