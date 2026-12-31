import type { UserKind } from './domain.ts';
import { ROSTER_ROLES } from './organization.ts';
import type { Role } from './rbac.ts';

/**
 * The register of interests (organization mode): each member keeps a
 * standing list of what could bear on the group's decisions (a job, a
 * directorship, shares, a gift, a close relationship), and says when it
 * was last complete. Kept here so the API, the web app and the tests
 * agree on the kinds and the limits.
 */

/** What an entry is about, in the order the form offers them. */
export const INTEREST_KINDS = [
  'employment',
  'directorship',
  'shareholding',
  'gift',
  'relationship',
  'other',
] as const;
export type InterestKind = (typeof INTEREST_KINDS)[number];

/** The most entries one person keeps in one workspace's register. */
export const INTEREST_ENTRIES_MAX = 30;

/** The longest description of one entry, in characters. */
export const INTEREST_DESCRIPTION_MAX = 500;

/** The earliest year an entry may say it began. */
export const INTEREST_SINCE_YEAR_MIN = 1900;

/** The latest year an entry may say it began, as for any other day in the app. */
export const INTEREST_SINCE_YEAR_MAX = 2999;

/** Changes to the register, and confirmations, one person makes in a minute. */
export const INTEREST_WRITES_PER_MINUTE = 30;

/**
 * Whether entries changed after the register was last confirmed: never
 * confirmed counts as not changed since, as there is nothing to compare.
 * Timestamps are ISO strings, as the API sends them.
 */
export function changedSinceConfirmed(
  entries: readonly { updatedAt: string }[],
  confirmedAt: string | null,
): boolean {
  if (confirmedAt === null) return false;
  const confirmed = Date.parse(confirmedAt);
  return entries.some((entry) => Date.parse(entry.updatedAt) > confirmed);
}

/** How old a confirmation may grow, in days, before its person is due to confirm again. */
export const INTEREST_CONFIRM_EVERY_DAYS = 365;

const DAY_MS = 86_400_000;

/** The most workspaces Your day lists where you are due to confirm. */
export const MY_INTEREST_CONFIRMATIONS_SHOWN = 20;

/** Why someone is due to confirm their register: never, too long ago, or an entry changed since. */
export const INTEREST_DUE_REASONS = ['never', 'old', 'changed'] as const;
export type InterestDueReason = (typeof INTEREST_DUE_REASONS)[number];

/**
 * Whether a person is due to confirm their register of interests in one
 * workspace, and why, or null when they are not. Only where organization
 * mode is on, and only for a person (never an agent) who is a member and
 * up today: not a guest, not an observer, not someone who left. Then they
 * are due when they never confirmed, when their last confirmation is
 * INTEREST_CONFIRM_EVERY_DAYS or more old, or when an entry of theirs
 * changed after it. `lastChangedAt` is when their newest entry was added
 * or changed, or null for none.
 */
export function interestConfirmationDue(input: {
  organizationMode: boolean;
  role: Role;
  userKind: UserKind;
  /** On the workspace today: not an observer, not gone. */
  memberToday: boolean;
  confirmedAt: Date | null;
  lastChangedAt: Date | null;
  now: Date;
}): InterestDueReason | null {
  const { organizationMode, role, userKind, memberToday, confirmedAt, lastChangedAt, now } = input;
  if (!organizationMode || !memberToday || userKind !== 'human') return null;
  if (!ROSTER_ROLES.includes(role)) return null;
  if (confirmedAt === null) return 'never';
  if (now.getTime() - confirmedAt.getTime() >= INTEREST_CONFIRM_EVERY_DAYS * DAY_MS) return 'old';
  if (lastChangedAt !== null && lastChangedAt.getTime() > confirmedAt.getTime()) return 'changed';
  return null;
}
