import type { Tint } from '../../lib/tints.ts';
import { REPO } from '../landing/repo.ts';

/**
 * The newer parts of Robis, grouped by the job they do (`newer.tsx`). Each
 * names the What's new entry that shipped it, so a visitor can read how it
 * works and how it was checked, and the tests can hold every line to an
 * entry that exists (tests/how-it-works-newer.test.ts). Plain data, so the
 * site palette and the page's search data read it without React.
 */

export const NEWER_GROUPS = [
  'Plan and track',
  'Talk and decide',
  'Bring work in',
  'Connect your tools',
] as const;
export type NewerGroup = (typeof NEWER_GROUPS)[number];

/** Each group wears one colour of the family, and one sentence on what it is for. */
export const NEWER_GROUP_LOOK: Record<NewerGroup, { tint: Tint; line: string }> = {
  'Plan and track': { tint: 'lime', line: 'Shape each board to the way your team works.' },
  'Talk and decide': { tint: 'sky', line: 'Settle things without leaving the work.' },
  'Bring work in': { tint: 'amber', line: 'Gather work from wherever it starts.' },
  'Connect your tools': { tint: 'coral', line: 'Fit Robis around the tools you already use.' },
};

export type NewerPart = {
  readonly title: string;
  readonly line: string;
  readonly group: NewerGroup;
  /** Where to find it in the app, once signed in. */
  readonly where: string;
  /** The title of the What's new entry that shipped it. */
  readonly entry: string;
  /** The icon's name in `newer.tsx`. */
  readonly icon: string;
  /** Setup notes for whoever runs Robis, where there are any. */
  readonly docs?: string;
};

export const NEWER_PARTS: readonly NewerPart[] = [
  {
    title: 'Board fields',
    line: 'Keep your own details on every issue, such as a customer tier or a reviewer.',
    group: 'Plan and track',
    where: 'A board’s actions, Fields',
    entry: 'Boards can have their own fields',
    icon: 'fields',
  },
  {
    title: 'Issue types',
    line: 'Call an issue a bug, a feature, a task or a type of your own.',
    group: 'Plan and track',
    where: 'A board’s actions, Types',
    entry: 'Issue types, such as bug, feature and task',
    icon: 'types',
  },
  {
    title: 'Hill charts',
    line: 'Each milestone is a dot on a hill: still being worked out, or being made.',
    group: 'Plan and track',
    where: 'A board’s actions, Hill',
    entry: 'Hill charts for a board’s milestones',
    icon: 'hill',
  },
  {
    title: 'Dependency graph',
    line: 'See what holds up what, as cards joined by arrows.',
    group: 'Plan and track',
    where: 'A board’s views, Graph',
    entry: 'See how issues block each other as a graph',
    icon: 'graph',
  },
  {
    title: 'Time blocks',
    line: 'Drag your issues onto your week to plan when you will do each one.',
    group: 'Plan and track',
    where: 'The sidebar, Plan my week',
    entry: 'Plan when you will work on each issue',
    icon: 'week',
  },
  {
    title: 'Resolve targets per board',
    line: 'Say how long each priority may stay open, board by board.',
    group: 'Plan and track',
    where: 'A board’s actions, Response times',
    entry: 'A board can set its own response times',
    icon: 'target',
  },
  {
    title: 'Voice huddles',
    line: 'Talk in any chat with up to six people. Nothing is recorded.',
    group: 'Talk and decide',
    where: 'A chat’s actions, Start a huddle',
    entry: 'Start a voice huddle in any chat',
    icon: 'huddle',
  },
  {
    title: 'Voice notes',
    line: 'Say a comment out loud, and where the browser can, see it typed out.',
    group: 'Talk and decide',
    where: 'An issue’s comment box, the microphone',
    entry: 'Voice notes on comments, with the words typed out',
    icon: 'voice',
  },
  {
    title: 'Doc share links and drafts',
    line: 'Share a doc by link, or keep it to yourself until it is ready.',
    group: 'Talk and decide',
    where: 'A document’s Share, and New doc, Only me',
    entry: 'Share a doc by link, and keep drafts to yourself',
    icon: 'share',
  },
  {
    title: 'Approval before done',
    line: 'Work moved to Done waits until an approver says yes or sends it back.',
    group: 'Talk and decide',
    where: 'A board’s actions, Approval',
    entry: 'A board can ask for approval before work counts as done',
    icon: 'approve',
  },
  {
    title: 'Linear and Jira import',
    line: 'Bring issues across with their comments, labels, people and links.',
    group: 'Bring work in',
    where: 'A board’s actions, Import issues',
    entry: 'Bring issues straight from Linear or Jira',
    icon: 'import',
  },
  {
    title: 'Email a board',
    line: 'Give a board its own address: a new email becomes an issue.',
    group: 'Bring work in',
    where: 'A board’s More menu, Email this board',
    entry: 'Email a board to file an issue',
    icon: 'email',
  },
  {
    title: 'Feedback page and widget',
    line: 'People outside vote on ideas, and your release notes sit on your site.',
    group: 'Bring work in',
    where: 'A board’s actions, Feedback page',
    entry: 'A public feedback page where people post and vote on ideas',
    icon: 'feedback',
  },
  {
    title: 'Signals',
    line: 'Customer requests grouped by theme, so you see what keeps coming up.',
    group: 'Bring work in',
    where: 'The sidebar, Signals',
    entry: 'Signals: see which customer problems keep coming up',
    icon: 'signals',
  },
  {
    title: 'Scheduled automations',
    line: 'Rules that run on a timetable or when another tool calls, with if and else.',
    group: 'Connect your tools',
    where: 'Automations, a rule’s When',
    entry: 'Automations can run on a schedule, from a webhook, and with branches',
    icon: 'schedule',
  },
  {
    title: 'Slack and Discord',
    line: 'Post a board’s news to a channel, and file issues with /robis new.',
    group: 'Connect your tools',
    where: 'Automations, Slack and Discord',
    entry: 'Board news in Slack or Discord, and issues filed from there',
    icon: 'slack',
  },
  {
    title: 'Sign in with Google or GitHub',
    line: 'Or with your company’s own sign-in, where whoever runs Robis turns it on.',
    group: 'Connect your tools',
    where: 'Sign in, and Account, Sign-in methods',
    entry: 'Sign in with Google, GitHub or your company’s own sign-in',
    icon: 'signin',
    docs: `${REPO}/blob/main/docs/DEPLOY.md#signing-in-with-google-github-or-your-companys-own-sign-in`,
  },
  {
    title: 'Your own coding agent',
    line: 'Hand an issue to an agent you run; it reports back through MCP.',
    group: 'Connect your tools',
    where: 'An issue’s actions, Hand to agent',
    entry: 'Hand an issue to your own coding agent',
    icon: 'agent',
  },
];

/** A part's anchor on How it works: `#newer-signals`. */
export const NEWER_ANCHOR = 'newer-';
