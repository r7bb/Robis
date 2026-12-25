/**
 * The five stops of one keystroke (`key-path.tsx`): pressing 4 on a card,
 * which on the real board moves it to Done (`lib/board-keys.ts`), followed
 * from the key to a teammate's screen.
 *
 * Each claim is one the repository makes and checks: the local store is
 * what the screen reads (`shared/sync/src/engine.ts`), the queue is in
 * IndexedDB, the server keeps a ledger of the ids it has done, and events
 * leave Postgres in the same transaction as the write. The `trace` lines
 * are a sketch of what each stop holds, not a capture, and the page says so.
 */

export type StopId = 'key' | 'local' | 'outbox' | 'server' | 'teammate';

export type Stop = {
  id: StopId;
  /** The short name under the station. */
  name: string;
  title: string;
  body: string;
  /** What the stop holds at this moment, drawn as a few lines of mono. */
  trace: readonly string[];
};

export const STOPS: readonly Stop[] = [
  {
    id: 'key',
    name: 'Key',
    title: 'You press 4',
    body: 'On the board, 4 moves the selected card to Done. The handler does not call the server, so nothing on screen waits for it.',
    trace: ['keydown "4"', 'ROB-128 to Done'],
  },
  {
    id: 'local',
    name: 'This device',
    title: 'The browser keeps it first',
    body: 'The change is written to IndexedDB, the browser’s own database, and the board redraws from there. What you see comes from this copy, which is why the board still works with no connection at all.',
    trace: ['issues / ROB-128', 'status: DONE', 'pending: true'],
  },
  {
    id: 'outbox',
    name: 'Outbox',
    title: 'A queue that outlives the tab',
    body: 'The same change waits in a queue, also in IndexedDB, under an id made on this device. Close the tab or lose the signal and it is still there when you come back.',
    trace: ['queue: 1 waiting', 'id: made on this device'],
  },
  {
    id: 'server',
    name: 'Server',
    title: 'Sent when the network allows',
    body: 'The queue drains in order. The server records every id it has done, so a retry after a lost reply gets the first answer back instead of moving the card twice.',
    trace: ['PATCH /issues/ROB-128', 'id seen before? no', 'saved, answer kept'],
  },
  {
    id: 'teammate',
    name: 'Teammate',
    title: 'And then on Mia’s screen',
    body: 'The write and its event commit in one Postgres transaction, so there is never an event for a change that rolled back. The WebSocket gateway hears it and tells everyone with the board open.',
    trace: ['issue.updated', 'to everyone on the board'],
  },
];

/** How far along the rail a stop sits, from 0 at the first to 1 at the last. */
export function railShare(index: number, count: number = STOPS.length): number {
  if (count <= 1) return 0;
  return Math.max(0, Math.min(index, count - 1)) / (count - 1);
}
