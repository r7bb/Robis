/**
 * The board's workspace as demo:day works in it (day-board.ts): who is
 * there, signed in, and what earlier steps found or made, by name. Each
 * step runs on its own: a refusal is logged, loudly, and the rest goes on.
 */

import type { Stack } from './client.ts';
import type { Log, Signed } from './crew.ts';
import type { Cast } from './day-board-plan.ts';
import { attempt } from './day-place.ts';

export type BoardRoom = {
  stack: Stack;
  workspaceId: string;
  people: Readonly<Record<Cast, Signed>>;
  log: Log;
  /** Documents by title, as found or made. */
  documents: ReadonlyMap<string, string>;
  /** Seats in use by name, lower case, as found or made. */
  seats: ReadonlyMap<string, { id: string; voting: boolean }>;
};

/** The workspace's API path. */
export const base = (room: Pick<BoardRoom, 'workspaceId'>) => `/workspaces/${room.workspaceId}`;

/** Someone's user id. */
export const idOf = (room: BoardRoom, who: Cast) => room.people[who].userId;

/** Every person's user id, by who they are. */
export const idsOf = (room: BoardRoom): Record<Cast, string> => ({
  owner: idOf(room, 'owner'),
  alex: idOf(room, 'alex'),
  john: idOf(room, 'john'),
  mia: idOf(room, 'mia'),
});

/** A seat's id by name, or null when the workspace has none of that name. */
export const seatId = (room: BoardRoom, name: string) =>
  room.seats.get(name.toLowerCase())?.id ?? null;

/** A document's id by title, or null when it was not made. */
export const documentId = (room: BoardRoom, title: string) => room.documents.get(title) ?? null;

/** One step of the board's day, which may fail alone: logged as `board: ... did not happen`. */
export const boardStep = <T>(
  room: Pick<BoardRoom, 'log'>,
  what: string,
  step: () => Promise<T>,
  fallback: T,
) => attempt(`board: ${what}`, step, fallback, room.log);
