import type { IssuePriority, IssueStatus } from '@robis/shared';

/**
 * A board card held still on a phone and let go (touch-drag.ts) opens a
 * menu to move it in one tap, rather than carrying it across a narrow
 * screen a column at a time.
 */

export type MoveChoice = { status: IssueStatus; here: boolean };

/** The board's columns, in its order, with the one the card is in now marked. */
export function moveChoices(columns: readonly IssueStatus[], current: IssueStatus): MoveChoice[] {
  return columns.map((status) => ({ status, here: status === current }));
}

/** Most urgent first and none last, as P then 1 to 4 and 0 name them. */
const PRIORITY_ORDER: readonly IssuePriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'];

/** A held card's priorities to choose from, with the one it has now marked. */
export function priorityChoices(
  current: IssuePriority,
): { priority: IssuePriority; here: boolean }[] {
  return PRIORITY_ORDER.map((priority) => ({ priority, here: priority === current }));
}
