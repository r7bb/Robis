import { isSameDay } from '../../lib/time.ts';

/**
 * Runs of messages: consecutive ones from one person, close in time, read
 * as one turn, as WhatsApp and iMessage group them. Only a run's first
 * bubble carries the name and a tail, and only its last the author's face.
 * No React, so it is tested alone.
 */

type Said = { authorId: string; createdAt: string };

/** Consecutive messages group only if they are also close in time. */
export const RUN_WINDOW_MS = 5 * 60_000;

/** Whether `message` carries on the run `previous` is in. */
export function continuesRun(message: Said, previous: Said | undefined): boolean {
  if (!previous) return false;
  if (previous.authorId !== message.authorId) return false;
  if (!isSameDay(previous.createdAt, message.createdAt)) return false;

  const gap = new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime();
  return gap < RUN_WINDOW_MS;
}

/** Where the message at `index` sits in its run: whether it starts it, and whether it ends it. */
export function placeInRun(
  messages: readonly Said[],
  index: number,
): { first: boolean; last: boolean } {
  const message = messages[index];
  if (!message) return { first: true, last: true };
  const next = messages[index + 1];
  return {
    first: !continuesRun(message, messages[index - 1]),
    last: !next || !continuesRun(next, message),
  };
}

/**
 * Whether a bubble carries its author's name: the first of someone else's
 * run, where more than two people talk. Your own never does, and in a
 * conversation of two it is plain who wrote the other side.
 */
export function nameShown({
  first,
  mine,
  group,
}: {
  first: boolean;
  mine: boolean;
  group: boolean;
}): boolean {
  return first && !mine && group;
}
