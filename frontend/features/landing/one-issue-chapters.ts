import type { Tint } from '../../lib/tints.ts';

/**
 * The chapters of one issue's story on the landing page (one-issue.tsx),
 * in order. Each gets an equal share of the scroll, and the slab behind the
 * card takes its tint; `one-issue.css` keys its animation ranges and the
 * slab's colours to this order, and tests/landing-journey.test.ts holds the
 * two together.
 */

export type Chapter = {
  title: string;
  body: string;
  /** The slab's colour while this chapter is on screen. */
  tint: Tint;
};

export const CHAPTERS: readonly Chapter[] = [
  {
    title: 'It starts as one card',
    body: 'Someone files the problem. From here on, everything that happens to it stays on it.',
    tint: 'lime',
  },
  {
    title: 'The answers live on the card',
    body: 'Who has it, when it is due, what it is waiting on and who moved it last. Nobody needs to ask in chat.',
    tint: 'sky',
  },
  {
    title: 'Then the train goes into a tunnel',
    body: 'Asha keeps working with no network. Her changes wait on her laptop and send themselves when she is back.',
    tint: 'amber',
  },
  {
    title: 'The fix is written together',
    body: 'Two people type in the same document at once, and neither loses a word.',
    tint: 'lilac',
  },
  {
    title: 'Done, on every screen at once',
    body: 'It moves to Done for everyone on the board, and the history keeps the whole story.',
    tint: 'sage',
  },
];
