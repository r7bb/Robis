import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Which way a block runs, seen from the issue you are on: it waits on the
 * other issue, or it holds the other one up.
 */
export type BlockWay = 'waits' | 'holds';

/** Each way, its name in the choice and the name of the box it fills, and the key its hint suggests. */
export const BLOCK_WAYS = [
  { way: 'waits', label: 'issue.way.waits', field: 'issue.addWay.waits', example: 12 },
  { way: 'holds', label: 'issue.way.holds', field: 'issue.addWay.holds', example: 14 },
] as const satisfies readonly {
  way: BlockWay;
  label: MessageKey;
  field: MessageKey;
  example: number;
}[];

/** A board key and number, such as WR-3. */
const ISSUE_KEY = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/;

/**
 * The box's hint: an example key from the issue's own board, so it reads
 * as one that could be there (WR-12 on WR-3), never the issue itself.
 * REL stands in when there is no key to go by yet.
 */
export function blockHint(
  way: BlockWay,
  issueKey: string | undefined,
  locale: Locale = 'en',
): string {
  const option = BLOCK_WAYS.find((candidate) => candidate.way === way) ?? BLOCK_WAYS[0];
  const match = issueKey ? ISSUE_KEY.exec(issueKey) : null;
  const own = match ? Number(match[2]) : null;
  const number = own === option.example ? option.example + 1 : option.example;
  return translate(locale, 'issue.wayHint', {
    way: translate(locale, option.label),
    key: `${match?.[1] ?? 'REL'}-${number}`,
  });
}

/** The link to write for a block made from `here`: which issue waits, which blocks. */
export function blockLink(
  way: BlockWay,
  here: string,
  other: string,
): { blockedId: string; blockerId: string } {
  return way === 'waits'
    ? { blockedId: here, blockerId: other }
    : { blockedId: other, blockerId: here };
}
