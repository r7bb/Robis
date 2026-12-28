import { addDays, instantOf, type Wall, wallOf } from './calendar.ts';
import type { IssuePriority, IssueStatus, LabelColour } from './domain.ts';

/**
 * The demo workspace (C5): a workspace with example work already in it, to
 * look around before making a real one. One board with issues at every
 * stage, a document, a channel beside #general and a meeting coming up, all
 * made by the person who asked for it, as their own. Nothing in it is real
 * and nothing in it is anyone else's.
 */

type DemoIssue = {
  title: string;
  priority: IssuePriority;
  status: IssueStatus;
  /** Weekdays from the day the demo is made to when it is due; 0 is today. */
  dueIn?: number;
  /** Given to the person who made the demo, so Today and the standup list it. */
  mine?: true;
  /** The demo labels it carries, by name. */
  labels?: readonly string[];
  /** Words in the issue, so the first one a visitor opens is not empty. */
  description?: string;
};

type DemoLabel = { name: string; colour: LabelColour; description: string };

export const DEMO_WORKSPACE = {
  name: 'Demo workspace',
  project: 'Website relaunch',
  issues: [
    {
      title: 'Agree what the new home page must say',
      priority: 'HIGH',
      status: 'DONE',
      labels: ['Copy'],
    },
    {
      title: 'Collect screenshots of the old site',
      priority: 'LOW',
      status: 'DONE',
      labels: ['Design'],
    },
    {
      title: 'Choose the new typeface',
      priority: 'LOW',
      status: 'DONE',
      labels: ['Design'],
    },
    {
      title: 'Draft the new navigation',
      priority: 'HIGH',
      status: 'IN_REVIEW',
      dueIn: 1,
      mine: true,
      labels: ['Design'],
      description:
        'Five items across the top, the same on every page.\n\n- [x] Sketch the top bar\n- [x] Agree the five items\n- [ ] Try it on a phone\n- [ ] Share the draft with the team\n\nA demo issue: tick an item to see the card count it.',
    },
    {
      title: 'Write copy for the pricing page',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      dueIn: 2,
      mine: true,
      labels: ['Copy'],
    },
    {
      title: 'Fix the contact form on small phones',
      priority: 'URGENT',
      status: 'IN_PROGRESS',
      dueIn: 0,
      mine: true,
      labels: ['Bug'],
      description:
        'What happened:\nTapping Send on the contact page does nothing on a small phone.\n\nWhat should have happened:\nThe message sends and a thank-you note shows.\n\nHow to see it:\nOpen the contact page on a phone, fill it in and tap Send.\n\nA demo issue.',
    },
    {
      title: 'Pick photographs for the about page',
      priority: 'MEDIUM',
      status: 'TODO',
      dueIn: 7,
      labels: ['Design'],
    },
    {
      title: 'Set up redirects from the old addresses',
      priority: 'HIGH',
      status: 'TODO',
      dueIn: 5,
      mine: true,
    },
    {
      title: 'Plan the launch announcement',
      priority: 'LOW',
      status: 'TODO',
      dueIn: 9,
      labels: ['Copy'],
    },
  ] satisfies readonly DemoIssue[],
  /** Labels the board's issues carry, so cards show them and the board narrows by one. */
  labels: [
    { name: 'Bug', colour: 'rose', description: 'Something on the site that does not work.' },
    { name: 'Copy', colour: 'sky', description: 'Words: pages, buttons and announcements.' },
    { name: 'Design', colour: 'amber', description: 'How the site looks: type, layout, pictures.' },
  ] satisfies readonly DemoLabel[],
  document: {
    title: 'Relaunch plan',
    body: `# Relaunch plan

## What we are doing
A simpler website: fewer pages, clearer words, and a contact form that works on a phone.

## Who decides what
Copy and pages: the board. Anything that needs talking through: the #relaunch channel. Anything that needs everyone at once: the weekly check-in.

## Open questions
1. Do the old blog posts move across, or stay where they are?
2. Who signs off the pricing page?

This is a demo document. Edit it freely, or open it in a second window and type in both at once.
`,
  },
  /**
   * A space for the relaunch's questions: one of the plan's open questions,
   * waiting for an answer, and a tip, so Spaces has something in it.
   */
  space: {
    name: 'Relaunch questions',
    description: 'Ask about the relaunch, and mark the reply that answers it. A demo space.',
    threads: [
      {
        kind: 'question',
        title: 'Do the old blog posts move across, or stay where they are?',
        body: 'The relaunch plan leaves this open. Moving them keeps old links working; leaving them keeps the new site small. Which way, and who decides? A demo question: answer it, then mark your reply as the answer.',
      },
      {
        kind: 'tip',
        title: 'Check the contact form on a real phone, not a narrow window',
        body: 'A narrow window on a computer hides what a real phone shows: the keyboard covering Send, and taps landing on the wrong field. A demo tip.',
      },
    ],
  },
  channel: {
    name: 'relaunch',
    topic: 'Talk about the website relaunch. A demo channel.',
  },
  meeting: {
    title: 'Relaunch check-in',
    agenda: 'What moved this week, what is stuck, and what is next. A demo meeting.',
    durationMinutes: 30,
    /** Local time it starts, on the next weekday. */
    hour: 10,
    /** Notes as if from last week's check-in, with follow-ups to try. */
    notes: [
      'Last check-in: navigation is close; pricing copy needs a second pass.',
      '',
      '- [ ] Share the navigation draft with the whole team',
      '- [ ] Ask legal to read the pricing page',
      'TODO: List every old address that needs a redirect',
    ].join('\n'),
  },
  /**
   * The kick-off a week ago, held: its notes record one decision and made
   * one follow-up an issue, each line ending with its key. Lines from 0.
   */
  pastMeeting: {
    title: 'Relaunch kick-off',
    agenda: 'What the new site must do, who does what, and when it goes out. A demo meeting.',
    durationMinutes: 45,
    /** Days before the demo is made; a weekend day moves back to the Friday. */
    daysAgo: 7,
    hour: 10,
    notes: [
      'Everyone agreed the old site is hard to use on a phone.',
      '- Navigation: five items at most, the same on every page.',
      'Decision: The new site goes out in one go, not page by page',
      '- [ ] Collect the analytics for the old site’s top pages',
      'TODO: Book a review of the home page copy',
    ],
    decisionLine: 2,
    issueLine: 3,
  },
  /**
   * A retrospective on the cycle just ended, by the person who made the
   * demo (`you`): a card in each column, two +1s, one card turned into a
   * decision waiting to be decided.
   */
  retro: {
    cards: [
      {
        column: 'went_well',
        body: 'The navigation draft was ready early, so everyone could try it.',
        author: 'you',
        votes: ['you'],
      },
      {
        column: 'went_well',
        body: 'Short check-ins kept everyone on the same page.',
        author: 'you',
      },
      {
        column: 'went_badly',
        body: 'The contact form bug only showed up on a real phone, and late.',
        author: 'you',
        votes: ['you'],
      },
      {
        column: 'try_next',
        body: 'Write down who owns each page before the work on it starts.',
        author: 'you',
        toDecision: true,
      },
      {
        column: 'try_next',
        body: 'Keep a list of old addresses as pages move.',
        author: 'you',
      },
    ],
  },
  /** The team's word on the board, beside what its issues say. */
  update: {
    health: 'at_risk',
    body: 'Navigation is in review, but the contact form on small phones is still broken and the redirects have not started. A demo update.',
  },
  /** Which demo issue waits on which, by title. */
  blocks: [
    {
      blocked: 'Plan the launch announcement',
      blocker: 'Set up redirects from the old addresses',
    },
  ],
  /**
   * The board's work planned in a two-week cycle from the day the demo is
   * made, and before it the two weeks just ended, with the work done then
   * all done in it, so the Feed has a cycle cleared to celebrate.
   */
  cycle: { name: 'Relaunch, part one', days: 14, previous: { name: 'Groundwork', days: 14 } },
  /** A template for the board's bugs, to file from. */
  template: {
    name: 'Bug report',
    title: 'Bug:',
    description: 'What happened:\n\nWhat should have happened:\n\nHow to see it:',
    priority: 'HIGH',
  },
  /** A release three weeks out, with the work it must carry, by title. */
  release: {
    name: 'Relaunch 1.0',
    days: 21,
    issues: [
      'Agree what the new home page must say',
      'Draft the new navigation',
      'Fix the contact form on small phones',
      'Set up redirects from the old addresses',
    ],
  },
  /**
   * The board has triage on, with its owner watching this week, and two
   * suggestions from outside waiting: one a likely copy of a board issue.
   */
  triage: {
    waiting: [
      {
        title: 'Contact form will not send on my phone',
        description: 'Tapping Send on the contact page does nothing on a small phone.',
      },
      {
        title: 'Add a dark theme to the new site',
        description: 'Reading the blog at night is bright. A dark theme would help.',
      },
    ],
  },
  /**
   * An automation rule, made before the board is filled, so the rule runner
   * meets the demo's issues as they are filed: it comments on the urgent one
   * and passes over the rest, and the rules page has real runs to show.
   */
  rule: {
    name: 'Urgent work gets a daily word',
    trigger: 'issue.created',
    conditions: [{ field: 'priority', op: 'is', value: 'URGENT' }],
    action: {
      kind: 'comment',
      body: 'This one is urgent: a line here each day until it is fixed, please. A demo rule.',
    },
  },
  /** An issue filed every week, as a team would. */
  repeat: {
    title: 'Weekly check of the site on small phones',
    cadence: 'weekly',
    weekday: 1,
    hour: 9,
    priority: 'MEDIUM',
  },
} as const;

/**
 * When the demo meeting starts: 10:00 on the next weekday after `now`, in
 * `zone`, so it is upcoming whenever the demo is made and lands in working
 * hours wherever the person is.
 */
export function demoMeetingStart(now: Date, zone: string): Date {
  const day = onWeekday(addDays(wallOf(now, zone), 1));
  return instantOf({ ...day, hour: DEMO_WORKSPACE.meeting.hour, minute: 0 }, zone);
}

/**
 * When the demo's past meeting started: `daysAgo` before `now` at its hour
 * in `zone`, moved back to the Friday when that is a weekend day.
 */
export function demoPastMeetingStart(now: Date, zone: string): Date {
  const { daysAgo, hour } = DEMO_WORKSPACE.pastMeeting;
  let day: Wall = addDays(wallOf(now, zone), -daysAgo);
  while (isWeekend(day)) day = addDays(day, -1);
  return instantOf({ ...day, hour, minute: 0 }, zone);
}

const isWeekend = (day: Wall) =>
  [0, 6].includes(new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay());

/** `day` if it is a weekday, otherwise the Monday after. */
function onWeekday(day: Wall): Wall {
  let next = day;
  while (isWeekend(next)) next = addDays(next, 1);
  return next;
}

const dayText = (day: Wall) =>
  `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;

/** Which demo issue carries which demo label, both by name. */
export const DEMO_ISSUE_LABELS: readonly { title: string; label: string }[] = (
  DEMO_WORKSPACE.issues as readonly DemoIssue[]
).flatMap((issue) => (issue.labels ?? []).map((label) => ({ title: issue.title, label })));

/** The demo issues given to the person who made the demo, by title. */
export const DEMO_MINE: readonly string[] = (DEMO_WORKSPACE.issues as readonly DemoIssue[])
  .filter((issue) => issue.mine)
  .map((issue) => issue.title);

/**
 * When each demo issue with a `dueIn` is due, by title: that many weekdays on
 * from the day the demo is made, on its maker's clock, so the Timeline,
 * Calendar and Today show work coming up whenever the demo is made.
 */
export function demoDueDays(now: Date, zone: string): ReadonlyMap<string, string> {
  const today = onWeekday(wallOf(now, zone));
  const due = new Map<string, string>();
  for (const issue of DEMO_WORKSPACE.issues as readonly DemoIssue[]) {
    if (issue.dueIn === undefined) continue;
    let day = today;
    for (let step = 0; step < issue.dueIn; step++) day = onWeekday(addDays(day, 1));
    due.set(issue.title, dayText(day));
  }
  return due;
}
