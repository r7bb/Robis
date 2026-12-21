/**
 * The small card a meeting opens in the week: where it sits beside the
 * block that opened it, and how its repeat is put. Pure, for the tests.
 */

import { meetingState } from '../../lib/today.ts';

type Box = { left: number; top: number; right: number; bottom: number };

/** Space kept between the card and the block, and from the window's edges. */
const GAP = 8;

/**
 * To the right of the block if it fits, else to its left; level with its
 * top, but kept wholly inside the window.
 */
export function peekPlace(
  anchor: Box,
  view: { width: number; height: number },
  card: { width: number; height: number },
): { left: number; top: number } {
  const right = anchor.right + GAP;
  const left =
    right + card.width + GAP <= view.width ? right : Math.max(GAP, anchor.left - GAP - card.width);
  const top = Math.min(Math.max(GAP, anchor.top), Math.max(GAP, view.height - card.height - GAP));
  return { left, top };
}

/** Which of its repeats this is, counted from one ("3 of 8"); null for a meeting held once. */
export function repeatLine(
  week: number,
  repeatCount: number | null,
): { at: number; count: number } | null {
  if (repeatCount === null || repeatCount < 2) return null;
  return { at: week + 1, count: repeatCount };
}

/**
 * The link the card's Join opens: the meeting's own, from any time before
 * it until it ends, as a calendar's event card has it; null without a link
 * or once it is over.
 */
export function joinLinkOf(
  meeting: { startsAt: string; durationMinutes: number; joinUrl: string | null },
  now: Date,
): string | null {
  if (!meeting.joinUrl) return null;
  if (meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now) === 'over')
    return null;
  return meeting.joinUrl;
}
