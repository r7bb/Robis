import { diffEdit } from '@robis/shared';
import { shiftCaret } from '../landing/sync-pair.ts';

/**
 * The words and small rules behind "Cut the wire" (`cut-the-wire.tsx`).
 *
 * The demo itself runs on `SyncPair`, two real Yjs documents with a link
 * between them that the visitor can cut. What lives here is everything
 * around it that can be wrong without a browser: what the counters say,
 * what Mia types and where, where a caret goes when text arrives in front
 * of it, and what the merge receipt reports. Tests read this module
 * directly (`tests/how-it-works-wire.test.ts`), since they cannot load a
 * `.tsx` file.
 */

/** The card both people start from. */
export const WIRE_SEED = 'Ship the offline queue';

/**
 * What the simulated Mia types, one phrase each time she is asked, in turn.
 * Each goes on the end of the title, so a visitor typing in the middle sees
 * two separate edits survive, and one typing at the end sees the two
 * phrases land one after the other rather than shuffled together.
 */
export const MIA_PHRASES: readonly string[] = [
  ' before Friday',
  ' (tests are green)',
  ' and tell support',
  ' with the retry ledger',
];

/** The phrase Mia types on her n-th turn, wrapping round the list. */
export function miaPhrase(turn: number): string {
  const count = MIA_PHRASES.length;
  return MIA_PHRASES[((turn % count) + count) % count] ?? '';
}

/** One side's counter: what is waiting to cross the wire. */
export function waitingLabel(count: number): string {
  if (count <= 0) return 'Nothing waiting';
  return count === 1 ? '1 change waiting' : `${count} changes waiting`;
}

/** At most this many dots in a queue; past it the count speaks for itself. */
export const QUEUE_DOTS_MAX = 14;

/** How many dots to draw for a queue, and whether some were left out. */
export function queueDots(count: number): { dots: number; more: boolean } {
  const dots = Math.max(0, Math.min(count, QUEUE_DOTS_MAX));
  return { dots, more: count > QUEUE_DOTS_MAX };
}

/** Read out when the wire is cut, before anything has queued. */
export const CUT_MESSAGE =
  'Offline. Changes now wait on each side until the wire is joined. Mia carries on in hers.';

/** The status line under the panes, and what a merge is read out as. */
export function wireStatus(state: {
  online: boolean;
  you: number;
  mia: number;
  merged: number | null;
}): string {
  if (!state.online) {
    return `Offline. ${waitingLabel(state.you)} on your side, ${lower(waitingLabel(state.mia))} on Mia’s.`;
  }
  if (state.merged === null) return 'Online. Each change crosses as it is made.';
  if (state.merged === 0) return 'Back online. There was nothing to merge.';
  const changes = state.merged === 1 ? '1 change' : `${state.merged} changes`;
  return `Back online. ${changes} merged, and both screens now read the same.`;
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Where a caret belongs after the text around it changed underneath it.
 * Without this, every letter Mia types would throw your caret to the end
 * of the field.
 */
export function followText(before: string, after: string, caret: number): number {
  if (before === after) return caret;
  return shiftCaret(caret, diffEdit(before, after));
}

/**
 * What one side received when the wire came back: the text that arrived,
 * found by comparing its text before and after the merge. Empty when
 * nothing came across.
 */
export function arrived(before: string, after: string): string {
  if (before === after) return '';
  return diffEdit(before, after).insert;
}

/**
 * The receipt shown after a merge, one line per side, so the visitor can
 * see that neither person's words were dropped. Phrases are quoted as
 * typed, trimmed of the spaces either side.
 */
export function mergeReceipt(you: string, mia: string): string[] {
  const lines: string[] = [];
  if (mia.trim()) lines.push(`Your card received "${mia.trim()}" from Mia.`);
  if (you.trim()) lines.push(`Mia’s card received "${you.trim()}" from you.`);
  if (lines.length === 0) lines.push('Neither side had changed, so nothing crossed.');
  return lines;
}
