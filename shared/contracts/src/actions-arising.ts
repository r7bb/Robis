import type { IssueStatus } from './domain.ts';

/**
 * Actions from the last meeting: the follow-ups in the notes of the
 * meeting before, each with how its issue stands now. Kept here so the
 * API, the web app and the tests agree on what counts as open and done.
 */

/** How an issue made from a follow-up stands: still to do, finished, or dropped. */
export const ARISING_STATES = ['open', 'done', 'canceled'] as const;
export type ArisingState = (typeof ARISING_STATES)[number];

/** The state an issue's status reads as: done and cancelled as they are, every other status open. */
export function arisingState(status: IssueStatus): ArisingState {
  if (status === 'DONE') return 'done';
  if (status === 'CANCELED') return 'canceled';
  return 'open';
}

/**
 * What a follow-up's issue says, as far as counting goes: its state, or
 * `hidden` (on a private board the reader is not on) or `missing` (no
 * issue has its key any more); null for a follow-up with no issue.
 */
type CountedAction = {
  doneInNotes: boolean;
  issue: { state: ArisingState | 'hidden' | 'missing' } | null;
};

/**
 * How many actions are open and how many done. One with an issue counts as
 * its issue stands; one without, as its line is ticked or not. A
 * cancelled issue is neither, and so is one hidden from the reader (its
 * state is not theirs to know) or one that has gone.
 */
export function arisingCounts(actions: readonly CountedAction[]): { open: number; done: number } {
  let open = 0;
  let done = 0;
  for (const { doneInNotes, issue } of actions) {
    const state = issue ? issue.state : doneInNotes ? 'done' : 'open';
    if (state === 'open') open += 1;
    if (state === 'done') done += 1;
  }
  return { open, done };
}
