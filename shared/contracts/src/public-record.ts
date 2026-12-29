/**
 * The public record (O6), without a database or React: an organization's
 * adopted motions, approved minutes and decided decisions on one page,
 * for anyone with its address. Off for every workspace until an owner
 * turns it on (`record:publish`).
 *
 * The rules, written down here:
 * - The address holds 256 random bits (`PUBLIC_PAGE_TOKEN`), never the
 *   workspace's id or name. Off, the address answers not found at once;
 *   on again, there is a new one.
 * - Only three things are ever on it: main motions adopted by a vote,
 *   minutes as a motion approved them (the standing version's text), and
 *   decisions that were decided, on no board or on a board that is not
 *   private. Never a draft or submitted minutes, a failed or withdrawn
 *   motion, a proposed decision, a document, a chat or direct message,
 *   anyone's email address, or a private board's anything.
 * - Motions and decisions name seats, never people. A vote's totals show
 *   only where the members' view shows them (a roll call, or three votes
 *   or more); a secret ballot never shows who chose what.
 * - Approved minutes are shown word for word as approved, since their
 *   signature covers that text: they name the people marked present, and
 *   seat holders beside their seats, by display name.
 * - Each minutes and decision has a check anyone can run: minutes against
 *   their hash and signature, a decision against the hash its
 *   `decision.decided` audit event holds. An adopted motion is checked
 *   through the decision it became.
 */

/** The page's path for its address. */
export const publicRecordPath = (token: string) => `/record/${token}`;

/** The most of each kind the page lists, newest first. */
export const PUBLIC_RECORD_LISTED = 100;

/** What on the page can be checked. */
export const PUBLIC_RECORD_KINDS = ['minutes', 'decision'] as const;
export type PublicRecordKind = (typeof PUBLIC_RECORD_KINDS)[number];

export const isPublicRecordKind = (kind: string): kind is PublicRecordKind =>
  (PUBLIC_RECORD_KINDS as readonly string[]).includes(kind);
