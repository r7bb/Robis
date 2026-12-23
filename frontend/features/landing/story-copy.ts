import type { Tint } from '../../lib/tints.ts';

/**
 * The landing page's words that are lists rather than sentences: the
 * questions in the dark chapter and the feature cards. Kept as plain data
 * so they can be checked (tests/landing-story.test.ts) without rendering.
 */

/** What a team asks all day when the answers live in people's heads. */
export const QUESTIONS = [
  'Who has this now?',
  'Is it still blocked?',
  'Which doc was the plan in?',
  'Did the fix ship?',
  'Was that in chat or a comment?',
  'Who moved it to Done?',
  'What did we decide on Tuesday?',
  'Is anyone on it?',
  'When is it due again?',
  'Did my changes save?',
] as const;

export type Feature = {
  title: string;
  body: string;
  points: readonly string[];
  tint: Tint;
  /** Which real screen to show, and the part of it: zoom, then the top-left corner as shares of the image. */
  screen: number;
  zoom: number;
  x: number;
  y: number;
};

/** Four things Robis does, each shown on the real screen where it happens. */
export const FEATURES: readonly Feature[] = [
  {
    title: 'The answers live on the card',
    body: 'Who has it, when it is due and how late it is, on the card itself. Nobody needs to ask in chat.',
    points: [
      'Owner, priority and due date',
      'Overdue and blocked marks',
      'Comment counts at a glance',
      'Board, table or timeline',
    ],
    tint: 'lime',
    screen: 1,
    zoom: 2.1,
    x: 0.16,
    y: 0.245,
  },
  {
    title: 'Talk next to the work',
    body: 'Every workspace has its rooms beside the board, so a question about a card is asked where the card is.',
    points: [
      'Rooms beside every page',
      'Mentions that reach people',
      'Replies, pins and reactions',
      'Send later, or undo a send',
    ],
    tint: 'coral',
    screen: 1,
    zoom: 2,
    x: 0.5,
    y: 0.1,
  },
  {
    title: 'Your day, ready when you open it',
    body: 'What waits on you, what was said to you and what is on the calendar, together on one screen.',
    points: [
      'Catch up since you were last here',
      'Mentions, with the words',
      'Meetings today',
      'Your issues by board',
    ],
    tint: 'sky',
    screen: 0,
    zoom: 1.9,
    x: 0.05,
    y: 0.3,
  },
  {
    title: 'The team, in view',
    body: 'Who is here now, what they shared and what is overdue, without a meeting to find out.',
    points: [
      'Who is here right now',
      'Stories and posts',
      'Your overdue issues',
      'Following, everyone or saved',
    ],
    tint: 'lilac',
    screen: 2,
    zoom: 2,
    x: 0.33,
    y: 0.12,
  },
];
