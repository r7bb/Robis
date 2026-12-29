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
};

/**
 * Five things Robis does, each shown in a small scene of the app
 * (`feature-scenes.tsx`). The last is for a team that works together for a
 * course or a project, and says in plain words who sees what.
 */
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
  },
  {
    title: 'Talk next to the work',
    body: 'Every workspace has its rooms beside the board, so a question about a card is asked where the card is.',
    points: [
      'Rooms beside every page',
      'Mentions that reach people',
      'Replies, pins and reactions',
      'Quick voice calls in any chat',
    ],
    tint: 'coral',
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
  },
  {
    title: 'For a course or a team project',
    body: 'Keep what the team decided and why, see who did what as plain counts, and check in every few weeks. An instructor can look on, at counts only, for the people who say yes.',
    points: [
      'Decisions with their reasons',
      'Counts, never a score',
      'Check ins and a team charter',
      'The team sees what the instructor viewed',
    ],
    tint: 'sage',
  },
];

export type Step = { title: string; body: string };

/** How someone starts, in the order they would: shown under the feature tiles (`three-steps.tsx`). */
export const STEPS: readonly Step[] = [
  {
    title: 'Try it',
    body: 'Open a workspace that is already in use, with a board, chat and documents. No account needed, and it is yours for a day.',
  },
  {
    title: 'Sign up',
    body: 'Make an account with your email address. For now that needs an invite code.',
  },
  {
    title: 'Bring your team',
    body: 'Start a workspace of your own and invite the people you work with.',
  },
];

/**
 * One small section for student organizations (`organizations.tsx`), under
 * the feature tiles: what organization mode is for, in plain words, with
 * no demo and no figures, and a way to the fuller account on How it works.
 */
export const ORGANIZATIONS = {
  title: 'For a club or a student government',
  body: 'Officers change every year, and what they knew tends to leave with them. Turn on organization mode and the work belongs to the role rather than the person, so whoever comes next finds it where the last one left it.',
  points: [
    'Roles with terms, each with its own notes',
    'A handover, with a letter to whoever comes next',
    'Motions, votes and minutes in meetings',
    'The yearly dates, on the right person’s day',
  ],
  more: 'How organization mode works',
  href: '/how-it-works#on-the-record',
} as const;
