import { can, type Role } from './rbac.ts';

/**
 * The team charter (D4): one text document a workspace's admins choose,
 * which each member reads and agrees to. An agreement names the words it
 * agreed to by a fingerprint of them (`charterVersion`), so when the words
 * change, earlier agreements stop counting and everyone is asked again.
 *
 * Why a fingerprint and not a version id: a document's text lives in a
 * live editing log that is folded away as it grows, and History keeps a
 * version at most every ten minutes and only the latest fifty. Neither
 * names "the words as they read when you agreed" for good. A fingerprint
 * of the words does, whenever it is worked out, by the server or by the
 * page someone is reading, and the same words always give the same one.
 */

/** The shape of a charter version: SHA-256 of its words, as lowercase hex. */
export const CHARTER_VERSION_PATTERN = /^[0-9a-f]{64}$/;

/**
 * How long a charter must sit unchanged before members are told it
 * changed: long enough that someone still typing sends one notice, not
 * one per sentence.
 */
export const CHARTER_QUIET_MS = 5 * 60_000;

/**
 * The words as the fingerprint reads them. Line endings are one kind, and
 * spaces at the ends of lines and blank lines at the end are left out:
 * a stray space someone cannot see is not a change anyone agreed to.
 */
export function charterWords(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\s+$/, '');
}

/** The version of a charter's words: SHA-256 of `charterWords`, lowercase hex. */
export async function charterVersion(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(charterWords(text));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Where one person stands with the charter as it reads now: agreed to
 * these words, agreed to earlier words that have changed since, or not
 * agreed at all.
 */
export type CharterStanding = 'agreed' | 'changed' | 'not_yet';

export function charterStanding(
  agreedVersion: string | null | undefined,
  currentVersion: string,
): CharterStanding {
  if (!agreedVersion) return 'not_yet';
  return agreedVersion === currentVersion ? 'agreed' : 'changed';
}

/** Whether an agreement still counts: only for the very words it agreed to. */
export function agreementIsCurrent(
  agreedVersion: string | null | undefined,
  currentVersion: string,
): boolean {
  return charterStanding(agreedVersion, currentVersion) === 'agreed';
}

/** How many have agreed to the words as they read now, of everyone asked. */
export function charterTally(
  people: readonly { agreedVersion: string | null }[],
  currentVersion: string,
): { agreed: number; asked: number } {
  const agreed = people.filter((person) =>
    agreementIsCurrent(person.agreedVersion, currentVersion),
  ).length;
  return { agreed, asked: people.length };
}

/**
 * Who is asked to agree: the people in the team. A guest is outside it,
 * and an agent is not a person, so neither is asked nor may agree.
 */
export function mayAgreeToCharter(role: Role, kind: 'human' | 'agent'): boolean {
  return kind === 'human' && can(role, 'charter:agree');
}
