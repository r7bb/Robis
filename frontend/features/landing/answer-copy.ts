/**
 * The lime chapter's card (`answers.tsx`): the dark chapter's questions,
 * each answered by one part of a single issue card. Plain data, so the
 * tests can hold every question to a part the card really draws.
 *
 * The card is an example, written for the page: its people, keys and dates
 * stand for any team's.
 */

/** The parts of the card a question can light. */
export const CARD_PARTS = ['owner', 'blocked', 'doc', 'thread', 'due', 'release'] as const;
export type CardPart = (typeof CARD_PARTS)[number];

export type Answer = {
  readonly question: string;
  readonly answer: string;
  readonly part: CardPart;
};

export const ANSWERS: readonly Answer[] = [
  { question: 'Who has this now?', answer: 'Mia has had it since Monday.', part: 'owner' },
  {
    question: 'Is it still blocked?',
    answer: 'No. What held it up was done yesterday.',
    part: 'blocked',
  },
  {
    question: 'Which doc was the plan in?',
    answer: 'The checkout plan, linked on the card.',
    part: 'doc',
  },
  {
    question: 'What did we decide on Tuesday?',
    answer: 'Keep saved cards and drop the retry.',
    part: 'thread',
  },
  { question: 'When is it due again?', answer: 'Friday, two days from now.', part: 'due' },
  { question: 'Did the fix ship?', answer: 'It goes out in release 2.4.', part: 'release' },
];
