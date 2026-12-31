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
