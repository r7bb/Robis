import type { NotificationKind, UnsubscribeKind } from '@robis/shared';

/** Each kind of notification as people read it (C3): the account page and the unsubscribe page. */
export const NOTIFICATION_KIND_NAMES: Record<NotificationKind, { name: string; when: string }> = {
  mention: { name: 'Mentions', when: 'Someone writes your @name in a comment.' },
  assignment: { name: 'Given to you', when: 'Someone makes you the assignee of an issue.' },
  issue_comment: {
    name: 'Comments on your issues',
    when: 'On an issue you filed or are assigned, by anyone but you.',
  },
  meeting: {
    name: 'Meeting changes',
    when: 'A meeting you are in is moved, changed or called off.',
  },
  meeting_soon: {
    name: 'Meetings starting',
    when: 'About ten minutes before a meeting you are in starts, with its link to join. Never by email.',
  },
  nudge: { name: 'Suggestions', when: 'A next step to try, at most one a week.' },
  space_reply: {
    name: 'Replies in spaces',
    when: 'Someone replies to your thread, or to your reply, in a space.',
  },
  space_answer: {
    name: 'Answers marked',
    when: 'Your reply is marked as the answer to a question.',
  },
  space_duplicate: {
    name: 'Asked before',
    when: 'Someone else marks your question as asked before, pointing to where it was first asked.',
  },
  ask: {
    name: 'Asks',
    when: 'Someone asks something of you in chat.',
  },
  story_reply: {
    name: 'Story replies',
    when: 'Someone replies to a story of yours.',
  },
  direct_message: {
    name: 'Direct messages',
    when: 'Someone writes to you directly. Never what they wrote: only who.',
  },
  cycle_ending: {
    name: 'Cycles ending',
    when: 'The day before a cycle ends, while issues of yours in it are still open.',
  },
  issue_due: {
    name: 'Issues due',
    when: 'The morning before an issue given to you is due, while it is still open.',
  },
  issue_target: {
    name: 'Past target',
    when: 'An open issue given to you passes the time its priority allows here, once each time its priority is set.',
  },
  issue_blocked: {
    name: 'Now blocked',
    when: 'Someone else made an issue given to you wait on another one that is not done yet.',
  },
  board_issue: {
    name: 'New on boards you watch',
    when: 'Someone else filed an issue straight onto a board you watch, or accepted one onto it from triage.',
  },
  issue_unblocked: {
    name: 'No longer blocked',
    when: 'An issue given to you was waiting on others, and the last of them is done or cancelled.',
  },
  release_due: {
    name: 'Releases due',
    when: 'The day before a release is due, while issues of yours in it are still open.',
  },
  triage_outcome: {
    name: 'Triage decisions',
    when: 'An issue you filed into a board’s triage is accepted, declined or marked a copy.',
  },
  proposal: {
    name: 'Proposals',
    when: 'An agent proposes a change and you are the one asked to approve or decline it.',
  },
  review_chase: {
    name: 'Stale reviews',
    when: 'An issue of yours, or on a board you approve for, has waited in review for days with no change.',
  },
  update_draft: {
    name: 'Weekly update drafts',
    when: 'The weekly update workflow drafted a board’s update for you to read and post.',
  },
  triage_arrival: {
    name: 'Triage arrivals',
    when: 'In your week on a board’s triage rota, something new arrives in its triage.',
  },
};

/** What an unsubscribe link can stop: each notification kind, and the Monday summary. */
export const UNSUBSCRIBE_KIND_NAMES: Record<UnsubscribeKind, { name: string; when: string }> = {
  ...NOTIFICATION_KIND_NAMES,
  weekly_summary: {
    name: 'Weekly summary',
    when: 'On Mondays: what you finished, what is due, and any week of yours on triage.',
  },
};
