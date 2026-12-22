/**
 * Moving between the meetings on the week's grid by the arrow keys, as a
 * calendar app has it: up and down to the meeting before or after on the
 * same day, left and right to the nearest day either side that has one, at
 * the meeting nearest in time of day. Pure, for the tests.
 */

export type MeetingStep = 'up' | 'down' | 'left' | 'right';

/** A meeting's block as the grid lays it out: its day (YYYY-MM-DD) and how far down the column it starts. */
export type Block = { day: string; top: number };

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

const ARROWS: Readonly<Record<string, MeetingStep>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** An arrow alone: with Alt it steps the chat rooms, and held down it keeps stepping. */
export function meetingStepOf(event: KeyLike): MeetingStep | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return null;
  return ARROWS[event.key] ?? null;
}

type Indexed = Block & { index: number };

const byTime = (a: Indexed, b: Indexed) => a.top - b.top || a.index - b.index;

function alongDay(blocks: readonly Indexed[], here: Indexed, step: 'up' | 'down') {
  const day = blocks.filter((block) => block.day === here.day).sort(byTime);
  const at = day.findIndex((block) => block.index === here.index);
  return day[at + (step === 'down' ? 1 : -1)] ?? null;
}

function acrossDays(blocks: readonly Indexed[], here: Indexed, step: 'left' | 'right') {
  const later = step === 'right';
  const beyond = blocks.filter((block) => (later ? block.day > here.day : block.day < here.day));
  const days = beyond.map((block) => block.day).sort();
  const nearestDay = later ? days[0] : days[days.length - 1];
  const nearness = (block: Indexed) => Math.abs(block.top - here.top);
  const there = beyond
    .filter((block) => block.day === nearestDay)
    .sort((a, b) => nearness(a) - nearness(b) || byTime(a, b));
  return there[0] ?? null;
}

/** The index of the block a step from `from` goes to, or null when there is none that way. */
export function meetingAfter(
  blocks: readonly Block[],
  from: number,
  step: MeetingStep,
): number | null {
  const indexed = blocks.map((block, index) => ({ ...block, index }));
  const here = indexed[from];
  if (!here) return null;
  const next =
    step === 'up' || step === 'down'
      ? alongDay(indexed, here, step)
      : acrossDays(indexed, here, step);
  return next?.index ?? null;
}
