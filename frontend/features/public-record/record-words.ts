import type { PUBLIC_RECORD_CHECK_RESULTS, PublicRecordKind } from '@robis/shared';

/**
 * The words of an organization's public record (O6), in British English
 * for anyone who opens it: what a check found, and dates as a reader far
 * from the meeting would want them, with the year.
 */

type CheckResult = (typeof PUBLIC_RECORD_CHECK_RESULTS)[number];

/** Whether a result means the item is as it was approved or decided. */
export const checkedOut = (result: CheckResult): boolean => result === 'intact';

const WHEN: Record<PublicRecordKind, string> = {
  minutes: 'approved',
  decision: 'decided',
};

/** What a check found, in plain words. */
export function checkWords(kind: PublicRecordKind, result: CheckResult): string {
  const when = WHEN[kind];
  switch (result) {
    case 'intact':
      return `Checks out: unchanged since it was ${when}.`;
    case 'changed':
      return `Does not check out: the words are not the ones that were ${when}.`;
    case 'unsigned':
      return 'Unchanged since approval, but not signed: this site had no signing key at the time.';
    case 'unknown_key':
      return 'Signed with a key this site no longer lists, so it cannot be checked here.';
    case 'key_retired':
      return 'Signed with a key retired before the minutes were approved, so this site no longer vouches for it.';
    case 'bad_signature':
      return 'Does not check out: the signature does not hold for these words.';
    case 'event_altered':
      return 'Does not check out: the record of the decision in the trail has been altered.';
    case 'event_missing':
      return 'Cannot be checked: the record of the decision is missing from the trail.';
  }
}

/** "12 January 2027", in UTC, so every reader sees the same day. */
export function recordDay(at: string | Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(at));
}

/** An instant as a `<time>` element's machine-readable value. */
export const isoOf = (at: string | Date): string => new Date(at).toISOString();

/** A roll call's vote, as the record says it. */
export const VOTE_WORDS = { yes: 'yes', no: 'no', abstain: 'abstained' } as const;
