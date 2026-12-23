/**
 * The real screens the landing page shows.
 *
 * Captured from the running app (the local demo workspace, Paper theme,
 * 1440 by 900 at twice the pixel density) into `frontend/public/screens/`.
 * Not mock-ups: each one is a screenshot of a page anyone can open in the
 * app, which is why the alt text says what is on it rather than what it
 * stands for.
 */
export type Screen = {
  src: string;
  /** The folder tab's label. */
  tab: string;
  alt: string;
};

const HOME: Screen = {
  src: '/screens/home.webp',
  tab: 'Your day',
  alt: 'The Robis home screen: a greeting, two weeks of activity across three workspaces, and cards for catching up, your day, mentions, meetings today and your issues by board.',
};

export const SCREENS: readonly Screen[] = [
  HOME,
  {
    src: '/screens/board.webp',
    tab: 'The board',
    alt: 'A Robis board with Todo, In Progress, In Review and Done columns of issue cards, and the team chat open beside it.',
  },
  {
    src: '/screens/feed.webp',
    tab: 'The feed',
    alt: 'The Robis feed: who is here now, the team’s stories, a box to share something, and your day’s overdue issues.',
  },
];

/** The screen at `index`, or the home screen when there is none. */
export function screenAt(index: number): Screen {
  return SCREENS[index] ?? HOME;
}
