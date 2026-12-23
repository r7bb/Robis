import type { Tint } from '../../lib/tints.ts';

/**
 * The rest of what Robis does, past the four scenes (`everything.tsx`):
 * every part of the app a team uses, in four groups, one line each. Plain
 * data so the tests can hold it to the app (tests/landing-story.test.ts).
 * Each line says only what the app does today.
 */

export const GROUPS = ['Plan', 'Talk', 'Know', 'Run'] as const;
export type Group = (typeof GROUPS)[number];

/** Each group wears one colour of the family. */
export const GROUP_TINTS: Record<Group, Tint> = {
  Plan: 'lime',
  Talk: 'sky',
  Know: 'amber',
  Run: 'coral',
};

export type Part = {
  readonly title: string;
  readonly line: string;
  readonly group: Group;
  /** The icon's name in `everything.tsx`. */
  readonly icon: string;
};

export const PARTS: readonly Part[] = [
  {
    title: 'Board, table and timeline',
    line: 'The same work three ways, with saved views that keep every filter.',
    group: 'Plan',
    icon: 'kanban',
  },
  {
    title: 'Cycles and releases',
    line: 'Plan work into cycles that never overlap, and ship it as releases.',
    group: 'Plan',
    icon: 'cycle',
  },
  {
    title: 'Sub-issues and blocks',
    line: 'Break work down and see at a glance what holds it up.',
    group: 'Plan',
    icon: 'tree',
  },
  {
    title: 'Your day',
    line: 'A plan for today from what is due, starting when your day does.',
    group: 'Plan',
    icon: 'day',
  },
  {
    title: 'Workload and time off',
    line: 'Who has how much, and who is away, before you assign anything.',
    group: 'Plan',
    icon: 'timer',
  },
  {
    title: 'Chat rooms',
    line: 'Rooms with replies, mentions, pins, saved messages and send later.',
    group: 'Talk',
    icon: 'chat',
  },
  {
    title: 'Direct messages',
    line: 'One to one, right beside the work instead of in another app.',
    group: 'Talk',
    icon: 'direct',
  },
  {
    title: 'Spaces',
    line: 'Questions answered in threads, linked to the issues they raise.',
    group: 'Talk',
    icon: 'question',
  },
  {
    title: 'Meetings and calendar',
    line: 'The week on one screen, with a way into each meeting from it.',
    group: 'Talk',
    icon: 'meeting',
  },
  {
    title: 'Feed and stories',
    line: 'Posts and short stories from the team, with reactions.',
    group: 'Talk',
    icon: 'feed',
  },
  {
    title: 'Documents',
    line: 'Plans and notes with their own contents, downloadable as Markdown.',
    group: 'Know',
    icon: 'doc',
  },
  {
    title: 'Search and the command palette',
    line: 'Find any issue, doc or message, or go anywhere from the keyboard.',
    group: 'Know',
    icon: 'search',
  },
  {
    title: 'Inbox',
    line: 'What needs you first, and snooze for everything else.',
    group: 'Know',
    icon: 'inbox',
  },
  {
    title: 'Insights',
    line: 'How work flows: where it waits and how long each status takes.',
    group: 'Know',
    icon: 'insights',
  },
  {
    title: 'Automations',
    line: 'Rules that act on your work when something happens to it.',
    group: 'Run',
    icon: 'automation',
  },
  {
    title: 'Time tracking',
    line: 'Log time on issues and take it away as a CSV file.',
    group: 'Run',
    icon: 'timer',
  },
  {
    title: 'Works offline',
    line: 'Keep working without a connection; changes sync when you are back.',
    group: 'Run',
    icon: 'offline',
  },
  {
    title: 'Passkeys',
    line: 'Sign in with a passkey instead of typing a password.',
    group: 'Run',
    icon: 'passkey',
  },
  {
    title: 'On your phone',
    line: 'Add it to your home screen and swipe between five screens.',
    group: 'Run',
    icon: 'phone',
  },
  {
    title: 'Agents over MCP',
    line: 'Let AI agents read and file issues, with only the access you give.',
    group: 'Run',
    icon: 'agent',
  },
];
