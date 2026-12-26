import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * What a board knows about blocked work, read per card: whether it waits,
 * on which issues, and which issues it holds up. Built from the open links
 * the server sends (both ends unfinished), so a card finished on either side
 * drops out of the picture.
 */
export type BlockLink = {
  blockedId: string;
  blockedKey: string;
  blockerId: string;
  blockerKey: string;
};

export type BoardBlocks = {
  /** Cards still waiting on an issue not yet done or canceled. */
  blocked: ReadonlySet<string>;
  /** For a waiting card, the keys of what it waits on. */
  waitingOn: ReadonlyMap<string, readonly string[]>;
  /** For a card others wait on, the keys of what it holds up. */
  holdingUp: ReadonlyMap<string, readonly string[]>;
};

/** How many keys are named before the rest are counted. */
const KEYS_NAMED = 3;

export const NO_BLOCKS: BoardBlocks = {
  blocked: new Set(),
  waitingOn: new Map(),
  holdingUp: new Map(),
};

export function boardBlocks(issueIds: readonly string[], links: readonly BlockLink[]): BoardBlocks {
  const waitingOn = new Map<string, string[]>();
  const holdingUp = new Map<string, string[]>();
  for (const link of links) {
    waitingOn.set(link.blockedId, [...(waitingOn.get(link.blockedId) ?? []), link.blockerKey]);
    holdingUp.set(link.blockerId, [...(holdingUp.get(link.blockerId) ?? []), link.blockedKey]);
  }
  return { blocked: new Set(issueIds), waitingOn, holdingUp };
}

/** Keys as a phrase: "REL-4", "REL-4 and REL-9", "REL-1, REL-2, REL-3 and 2 more". */
export function keysPhrase(keys: readonly string[], locale: Locale = 'en'): string {
  if (keys.length <= 1) return keys[0] ?? '';
  if (keys.length <= KEYS_NAMED) {
    return translate(locale, 'board.keysAnd', {
      first: keys.slice(0, -1).join(', '),
      last: keys.at(-1) ?? '',
    });
  }
  return translate(locale, 'board.keysMore', {
    first: keys.slice(0, KEYS_NAMED).join(', '),
    count: keys.length - KEYS_NAMED,
  });
}

/** The Blocked chip's title: what the card waits on, when known. */
export function blockedTitle(
  waitingOn: readonly string[] | undefined,
  locale: Locale = 'en',
): string {
  return waitingOn && waitingOn.length > 0
    ? translate(locale, 'board.waitingOn', { keys: keysPhrase(waitingOn, locale) })
    : translate(locale, 'board.waitingOnSome');
}

/** The chip on a card others wait on: short on the card, whole when read aloud. */
export function holdsUpChip(
  holdingUp: readonly string[] | undefined,
  locale: Locale = 'en',
): { text: string; title: string } | null {
  if (!holdingUp || holdingUp.length === 0) return null;
  return {
    text: translate(locale, 'board.holdsUp', { count: holdingUp.length }),
    title: translatePlural(locale, 'board.holdingUp', holdingUp.length, {
      keys: keysPhrase(holdingUp, locale),
    }),
  };
}
