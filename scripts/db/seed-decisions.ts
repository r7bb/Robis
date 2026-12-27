/**
 * The seeded workspaces' decisions: what each team chose, why, and what
 * it set aside, written to match the work on their boards and in their
 * rooms. Each set has one decided, one superseded by another, one with a
 * day to look at it again and one proposed from a chat message. Made by
 * `seed.ts` and `seed-course.ts` through the API's own writes, and by
 * demo:day through the API, in a workspace that has none yet (Launch's
 * only that way).
 */

import type { DemoDecisionSet } from '@robis/api/demo-decisions';

/** Engineering: the offline sync work and the API's rules. */
export const ENGINEERING_DECISIONS: DemoDecisionSet = {
  decided: {
    title: 'Answer 404, not 403, to anyone outside a workspace',
    statement:
      'Anyone who is not a member of a workspace gets 404 for everything in it, never 403.',
    rationale:
      'A 403 tells a stranger the workspace exists, which is half of what an attacker wants. Members still get 403 for what their role does not allow.',
    confidence: 'high',
    options: [
      { label: '404 for non-members', chosen: true },
      { label: '403 for non-members', chosen: false, reason: 'Says the workspace exists.' },
    ],
  },
  superseded: {
    title: 'Keep idempotency keys for a day',
    statement: 'The idempotency ledger forgets a key 24 hours after its first use.',
    rationale: 'A day covers a dropped connection and a retry with plenty to spare.',
    confidence: 'medium',
    options: [
      { label: 'One day', chosen: true },
      {
        label: 'One week',
        chosen: false,
        reason: 'Seven times the rows for retries we expect within minutes.',
      },
    ],
  },
  replacement: {
    title: 'Keep idempotency keys for a week',
    statement: 'The idempotency ledger forgets a key seven days after its first use.',
    rationale:
      'Phones left offline over a weekend replayed writes the ledger had already forgotten, and two comments landed twice. A week covers a long weekend; the table stays small.',
    confidence: 'high',
    options: [
      { label: 'One week', chosen: true },
      {
        label: 'One day',
        chosen: false,
        reason: 'Too short for a phone left offline over a weekend.',
      },
    ],
  },
  revisit: {
    title: 'Keep the audit trail for as long as the workspace exists',
    statement:
      'Audit events are kept until their workspace is deleted; nothing is trimmed by age for now.',
    rationale:
      'The trail is small, and a retention policy needs more thought than this cycle has room for. Look again when the retention issue is picked up.',
    confidence: 'low',
    revisitInDays: 30,
    options: [
      { label: 'Keep everything for now', chosen: true },
      {
        label: 'Trim events older than a year',
        chosen: false,
        reason: 'Would break the hash chain unless trimming is designed for it.',
      },
    ],
  },
  fromMessage: {
    message:
      'Proposal: every write the client queues offline carries an idempotency key, reactions and read marks included. No exceptions for the small ones.',
    title: 'Every queued write carries an idempotency key',
    statement:
      'Every write the client queues while offline is sent with an idempotency key, reactions and read marks included.',
    rationale:
      'A lost response without a key means a doubled reaction or comment when the queue replays.',
    confidence: 'high',
    options: [],
  },
};

/** The course team: a usability study for their course project. */
export const COURSE_DECISIONS: DemoDecisionSet = {
  decided: {
    title: 'Five participants in each round of testing',
    statement: 'Each round of usability testing has five participants, one session each.',
    rationale:
      'Five sessions show most of the problems one round can find, and they fit into a week of evening slots.',
    confidence: 'medium',
    options: [
      { label: 'Five participants', chosen: true },
      {
        label: 'Ten participants',
        chosen: false,
        reason: 'Two weeks of sessions for few new findings.',
      },
    ],
  },
  superseded: {
    title: 'Recruit participants from our own course',
    statement: 'Participants for the first round come from our own course.',
    rationale: 'Classmates are easy to reach and can come to a session between lectures.',
    confidence: 'medium',
    options: [
      { label: 'Classmates', chosen: true },
      { label: 'People outside the course', chosen: false, reason: 'Harder to find in time.' },
    ],
  },
  replacement: {
    title: 'Recruit participants from outside the course',
    statement: 'Participants come from outside our course, through the library’s noticeboard.',
    rationale:
      'Classmates had seen the app at our demo day, so they never got stuck where a new person would. Our tutor agreed the noticeboard is fine for a study this small.',
    confidence: 'high',
    options: [
      { label: 'People outside the course', chosen: true },
      { label: 'Classmates', chosen: false, reason: 'They already knew the app.' },
    ],
  },
  revisit: {
    title: 'Meet twice a week until the first round is written up',
    statement: 'We meet on Tuesdays and Thursdays until the first round’s findings are written up.',
    rationale: 'Recruiting and sessions need quick answers. Look again once the write-up is in.',
    confidence: 'medium',
    revisitInDays: 21,
    options: [
      { label: 'Twice a week', chosen: true },
      { label: 'Once a week', chosen: false, reason: 'Too slow while sessions are being booked.' },
    ],
  },
  fromMessage: {
    message:
      'Shall we each own one task in the test script, from writing it to writing up what we saw? Then nothing falls between us.',
    title: 'Each person owns one task in the test script',
    statement:
      'Each of us owns one task in the test script: writing it, running it in the sessions and writing up what we saw.',
    rationale: 'Shared tasks were the ones nobody finished last term.',
    confidence: 'medium',
    options: [],
  },
};

/** Launch: the public launch of the app. Made by demo:day only. */
export const LAUNCH_DECISIONS: DemoDecisionSet = {
  decided: {
    title: 'Launch on a Tuesday morning',
    statement: 'The public launch goes out on a Tuesday at ten in the morning, UK time.',
    rationale:
      'Early in the week leaves days to fix what people find, and ten in the morning catches Europe at work and the US East Coast soon after.',
    confidence: 'medium',
    options: [
      { label: 'Tuesday morning', chosen: true },
      {
        label: 'Friday afternoon',
        chosen: false,
        reason: 'Nobody around to fix things over the weekend.',
      },
    ],
  },
  superseded: {
    title: 'A one-minute demo video',
    statement: 'The launch post carries a demo video of one minute at most.',
    rationale: 'Short enough that people watch it to the end.',
    confidence: 'medium',
    options: [
      { label: 'One minute', chosen: true },
      { label: 'Two minutes', chosen: false, reason: 'Fewer people watch to the end.' },
    ],
  },
  replacement: {
    title: 'A two-minute demo video',
    statement: 'The launch post carries a demo video of two minutes.',
    rationale:
      'Cut to one minute, the board and the offline replay never both fit. Two minutes shows both without rushing.',
    confidence: 'high',
    options: [
      { label: 'Two minutes', chosen: true },
      { label: 'One minute', chosen: false, reason: 'Leaves out the offline replay.' },
    ],
  },
  revisit: {
    title: 'No paid advertising at launch',
    statement:
      'Nothing is spent on advertising for the launch; the post, the demo and the press list carry it.',
    rationale:
      'We would rather see who comes on their own first. Look again a month after launch, with the sign-up numbers.',
    confidence: 'medium',
    revisitInDays: 30,
    options: [
      { label: 'No paid advertising', chosen: true },
      {
        label: 'A small search campaign',
        chosen: false,
        reason: 'Hard to tell what it brought in so early.',
      },
    ],
  },
  fromMessage: {
    message:
      'The status page should be linked from the footer of every page, not only the help centre. People look there first when something breaks.',
    title: 'Link the status page from every page’s footer',
    statement: 'Every page of the site links to the status page from its footer.',
    rationale: 'People look in the footer first when something breaks.',
    confidence: 'high',
    options: [],
  },
};

/** Each seeded workspace's set, by its slug. */
export const DECISIONS_BY_SLUG: Readonly<Record<string, DemoDecisionSet>> = {
  engineering: ENGINEERING_DECISIONS,
  launch: LAUNCH_DECISIONS,
  'group-project': COURSE_DECISIONS,
};
