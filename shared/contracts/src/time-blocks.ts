/**
 * Time blocks: time someone plans to spend on an issue, on their own week.
 * A block runs from one instant to another on quarter hours, at least a
 * quarter hour and at most twelve hours, and two of one person's blocks in
 * a workspace never overlap. Pure, on instants in milliseconds: every zone
 * in use today is a whole number of quarter hours from UTC, so a quarter
 * hour on the clock is a quarter hour since the epoch.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Blocks start and end on these. */
export const BLOCK_STEP_MINUTES = 15;
const STEP_MS = BLOCK_STEP_MINUTES * MINUTE_MS;
/** The longest block: a long day, not a week. */
export const BLOCK_MINUTES_MAX = 12 * 60;
/** Blocks one person keeps in one week of a workspace: far beyond a full week of quarter hours worth planning. */
export const TIME_BLOCKS_PER_WEEK_MAX = 100;
/** The most days one read of blocks covers: a week and its edges in any zone. */
export const TIME_BLOCKS_READ_DAYS_MAX = 9;
/** The hours the plan shows until its person picks others. */
export const PLAN_HOURS_DEFAULT = { start: 8, end: 19 } as const;

/** A block's span: from `start` up to, not including, `end`, in epoch milliseconds. */
export type BlockSpan = { start: number; end: number };

/** Whether an instant is on a quarter hour. */
export function onStep(at: number): boolean {
  return Number.isInteger(at) && at % STEP_MS === 0;
}

/** The nearest quarter hour to an instant. */
export function snapToStep(at: number): number {
  return Math.round(at / STEP_MS) * STEP_MS;
}

/** A length in minutes to the nearest quarter hour, a quarter hour at least and twelve hours at most. */
export function snapMinutes(minutes: number): number {
  const snapped = Math.round(minutes / BLOCK_STEP_MINUTES) * BLOCK_STEP_MINUTES;
  return Math.min(BLOCK_MINUTES_MAX, Math.max(BLOCK_STEP_MINUTES, snapped));
}

/** What is wrong with a span as a block, or null when nothing is. */
export type BlockProblem = 'order' | 'step' | 'too_long';

export function blockProblem({ start, end }: BlockSpan): BlockProblem | null {
  if (!(end > start)) return 'order';
  if (!onStep(start) || !onStep(end)) return 'step';
  if (end - start > BLOCK_MINUTES_MAX * MINUTE_MS) return 'too_long';
  return null;
}

/** Whether two spans share any time: one ending as the other starts does not. */
export function blocksOverlap(a: BlockSpan, b: BlockSpan): boolean {
  return a.start < b.end && b.start < a.end;
}

/** The first block `span` would overlap, leaving out the one being moved; null when it fits. */
export function firstClash<T extends BlockSpan & { id: string }>(
  blocks: readonly T[],
  span: BlockSpan,
  movingId?: string,
): T | null {
  return blocks.find((block) => block.id !== movingId && blocksOverlap(block, span)) ?? null;
}

/**
 * Midnight UTC on the Monday of the week holding `at`: the week a block
 * counts towards its person's weekly most. UTC rather than anyone's own
 * zone, so the server needs no zone to count; a cap, not a calendar.
 */
export function weekStartUtc(at: number): number {
  const midnight = Math.floor(at / DAY_MS) * DAY_MS;
  const weekday = new Date(midnight).getUTCDay();
  const sinceMonday = (weekday + 6) % 7;
  return midnight - sinceMonday * DAY_MS;
}

/** The length of a span in whole minutes. */
export function spanMinutes({ start, end }: BlockSpan): number {
  return Math.round((end - start) / MINUTE_MS);
}
