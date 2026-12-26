import { BOARD_COLUMNS, ISSUE_STATUSES, type IssueStatus, type LabelColour } from './domain.ts';

/**
 * A board's own statuses (Linear's workflow states), each inside one of the
 * usual five: "In design" is a kind of In progress, "Won’t fix" a kind of
 * Cancelled. The five stay what every count, filter and rule reads
 * (`issues.status`); a custom status only names where in its category an
 * issue sits (`issues.state_id`). A board with none of its own behaves as
 * it always has. Kept apart from the database and the screen, so the board,
 * its settings and the API agree and it is tested on its own.
 */

/** The most statuses of its own one board keeps. */
export const BOARD_STATES_MAX = 30;

/** The longest a status's name may be. */
export const BOARD_STATE_NAME_MAX = 40;

/** A status of a board's own, as the board needs it. */
export type BoardStateLike = {
  id: string;
  category: IssueStatus;
  name: string;
  colour: LabelColour;
  /** Its place among its category's, lowest first. */
  position: number;
};

/**
 * A column on the board: a category's own (built-in) status, its key the
 * category itself, or one of the board's, its key the status's id. The two
 * never collide: a category is a word, an id a uuid.
 */
export type BoardColumn = {
  key: string;
  status: IssueStatus;
  /** The board's own status, or null for the category's built-in one. */
  stateId: string | null;
  /** Its name as written, or null for a built-in one, named in the reader's language. */
  name: string | null;
  colour: LabelColour | null;
};

/** A category's statuses of the board's own, in their order. */
export function statesIn<T extends BoardStateLike>(
  states: readonly T[],
  category: IssueStatus,
): T[] {
  return states
    .filter((state) => state.category === category)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

const builtIn = (status: IssueStatus): BoardColumn => ({
  key: status,
  status,
  stateId: null,
  name: null,
  colour: null,
});

const custom = (state: BoardStateLike): BoardColumn => ({
  key: state.id,
  status: state.category,
  stateId: state.id,
  name: state.name,
  colour: state.colour,
});

/**
 * The board's columns, in the order of the five: each category's built-in
 * status first, then its own in their order. Cancelled has no column of
 * its own, as ever, but a status the board made inside it does: a board
 * that adds "Won’t fix" wants to drop work there.
 */
export function boardColumns(states: readonly BoardStateLike[]): BoardColumn[] {
  return ISSUE_STATUSES.flatMap((category) => [
    ...(BOARD_COLUMNS.includes(category) ? [builtIn(category)] : []),
    ...statesIn(states, category).map(custom),
  ]);
}

/**
 * The column an issue is in: its own status's, while that is one of the
 * board's and inside its category; otherwise its category's built-in one.
 * A status deleted, or never seen here yet, falls back the same way.
 */
export function columnKeyOf(
  issue: { status: IssueStatus; stateId?: string | null },
  columns: readonly BoardColumn[],
): string {
  const { stateId } = issue;
  if (!stateId) return issue.status;
  const column = columns.find((c) => c.key === stateId);
  return column && column.status === issue.status ? column.key : issue.status;
}

/** What moving an issue into a column sets: its category, and which of its statuses. */
export function placeOf(column: Pick<BoardColumn, 'status' | 'stateId'>): {
  status: IssueStatus;
  stateId: string | null;
} {
  return { status: column.status, stateId: column.stateId };
}

/**
 * An issue's status by name: its own status's, while it is one of the
 * board's inside its category, else its category's (`named`).
 */
export function statusNameOf(
  issue: { status: IssueStatus; stateId?: string | null },
  states: readonly BoardStateLike[],
  named: (status: IssueStatus) => string,
): string {
  const own = issue.stateId ? states.find((state) => state.id === issue.stateId) : undefined;
  return own && own.category === issue.status ? own.name : named(issue.status);
}

/**
 * A category's own statuses' ids with one moved a step up or down, for the
 * order to send; null when it is already at that end, or not there.
 */
export function movedOrder(
  states: readonly BoardStateLike[],
  stateId: string,
  step: -1 | 1,
): string[] | null {
  const state = states.find((s) => s.id === stateId);
  if (!state) return null;
  const ids = statesIn(states, state.category).map((s) => s.id);
  const at = ids.indexOf(stateId);
  const to = at + step;
  if (to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next[at] = ids[to]!;
  next[to] = stateId;
  return next;
}
