/**
 * A board's public feedback page: people without an account read the ideas
 * its team chose to show, post their own and vote for the ones they want.
 * The rules here are shared by the API, which enforces them, and the pages,
 * which say them before sending.
 */

/**
 * Where an idea stands with the team. Every idea starts unreviewed and is
 * seen only by the team until a member shows it; hidden takes it off the
 * page again.
 */
export const IDEA_STATES = ['unreviewed', 'public', 'hidden'] as const;
export type IdeaState = (typeof IDEA_STATES)[number];

/** An idea's title. */
export const IDEA_TITLE_MAX = 120;
/** An idea's details. */
export const IDEA_DETAILS_MAX = 2000;
/** The most ideas the public page lists: the most wanted first. */
export const IDEAS_SHOWN = 100;
/** The ideas the team's own list reads at a time, newest first; older ones come a page at a time. */
export const IDEAS_LISTED = 50;

/**
 * A browser's voting pass, which the API gives and signs: when it was made
 * (milliseconds, base 36), a random voter id and the signature over both
 * and the page. Only the voter id counts, as a salted hash per idea.
 */
export const IDEA_VOTER_PASS = /^[0-9a-z]{1,11}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/;
/** How old a pass must be before it votes: a script cannot make one and vote at once. */
export const IDEA_PASS_WAIT_MS = 5_000;
/** How long a pass votes for; then the browser asks for a new one. */
export const IDEA_PASS_LIFETIME_MS = 24 * 60 * 60_000;
/** How old a pass may be and still hand its voter on to a new one, so a browser stays one voter. */
export const IDEA_PASS_RENEW_MS = 30 * 24 * 60 * 60_000;

/** Why an idea is refused when its words hold an email address. */
export const IDEA_EMAIL_IN_WORDS = 'Please leave contact details in the email box, not the idea';

/** The line under an idea's details on the issue it files, saying where it came from. */
export const IDEA_FOOTER = 'Posted on the feedback page';

/** Where a board's feedback page lives on the web app, for a token. */
export function ideasPagePath(token: string): string {
  return `/f/${token}`;
}

/**
 * The description of the issue an idea files in triage: what they wrote,
 * then a line saying where it came from. Never the email they gave, which
 * is kept with the idea alone so it can be removed on its own.
 */
export function ideaDescription(details: string): string {
  const body = details.trim();
  return body ? `${body}\n\n${IDEA_FOOTER}` : IDEA_FOOTER;
}

/** The status of the issue an idea is linked to, and of the one that issue was marked a copy of. */
export type LinkedIssueStatus = {
  status: string | null;
  duplicateOfStatus: string | null;
};

/**
 * Whether an idea has shipped: the issue it is linked to is done, or that
 * issue was marked a copy of one that is. An idea with no issue, or whose
 * issue is gone, has not.
 */
export function ideaShipped(linked: LinkedIssueStatus): boolean {
  if (linked.status === null) return false;
  if (linked.duplicateOfStatus !== null) return linked.duplicateOfStatus === 'DONE';
  return linked.status === 'DONE';
}

/**
 * The public page's order: ideas still to come before those shipped, the
 * most votes first, then the newest. A new list; the one given is untouched.
 */
export function publicIdeaOrder<
  T extends { votes: number; shipped: boolean; createdAt: Date | string },
>(ideas: readonly T[]): T[] {
  const time = (at: Date | string) => new Date(at).getTime();
  return [...ideas].sort(
    (a, b) =>
      Number(a.shipped) - Number(b.shipped) ||
      b.votes - a.votes ||
      time(b.createdAt) - time(a.createdAt),
  );
}

/** An issue's key as someone types it (`web-12`, ` WEB-12 `), or null when it is not one. */
export function issueKeyParts(text: string): { key: string; number: number } | null {
  const found = /^([A-Za-z][A-Za-z0-9]{0,9})-(\d{1,9})$/.exec(text.trim());
  if (!found) return null;
  const number = Number(found[2]);
  if (!Number.isSafeInteger(number) || number < 1) return null;
  return { key: found[1]!.toUpperCase(), number };
}
