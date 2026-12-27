/**
 * The board under the promise, as data: small issue cards moving one lane
 * at a time from To do to Done, the way work moves across a board in the
 * app. What each card says is one of `HERO_CARDS`, never one already on
 * the board. Pure,
 * so the server and the client draw the same first board and the tests can
 * run it for ever.
 */

/** The lanes, named as the app names its statuses. */
export const LANES = ['To do', 'In progress', 'In review', 'Done'] as const;
const DONE = LANES.length - 1;

import { HERO_CARDS } from './hero-cards.ts';

/** How many colours of the mark's family an owner's face can wear. */
const TINT_COUNT = 4;

/** How many tiles are on the board, always. */
export const TILE_COUNT = 8;

/** How many finished tiles Done keeps before the oldest is shipped. */
export const DONE_KEEP = 3;

/** The most tiles a lane holds, so the board reads as even columns. */
export const LANE_KEEP = 3;

export type BoardTile = {
  readonly id: number;
  /** Which of `HERO_CARDS` it says. */
  readonly card: number;
  /** The colour of the owner's face on the card. */
  readonly tint: number;
  readonly lane: number;
};

export type Board = {
  readonly tiles: readonly BoardTile[];
  /** The id the next new tile gets. */
  readonly next: number;
};

/** A small seeded random (mulberry32): the same seed, the same board. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (random: () => number, count: number) => Math.floor(random() * count);

/**
 * A new card: the words next in turn after its id, passing over any the
 * board already shows, so the same card is never on it twice.
 */
function tileOf(
  id: number,
  lane: number,
  random: () => number,
  shown: readonly BoardTile[],
): BoardTile {
  const taken = new Set(shown.map((tile) => tile.card));
  let card = id % HERO_CARDS.length;
  while (taken.has(card)) card = (card + 1) % HERO_CARDS.length;
  return { id, lane, card, tint: pick(random, TINT_COUNT) };
}

/** The first board: a few tiles in every lane, most of them still to do. */
export function boardOf(seed: number): Board {
  const random = seeded(seed);
  const lanes = [3, 2, 1, 2];
  // Built up in turn, since each new card passes over the words already drawn.
  const tiles: BoardTile[] = [];
  for (const lane of lanes.flatMap((count, at) => Array.from({ length: count }, () => at))) {
    tiles.push(tileOf(tiles.length, lane, random, tiles));
  }
  return { tiles, next: tiles.length };
}

/**
 * One step of work: a tile not yet done moves one lane on. When Done
 * then holds more than it keeps, its oldest tile ships (leaves the board)
 * and a new one arrives in To do, so the board never empties or fills up.
 * Lanes stay even (`moversOf`): none takes more than `LANE_KEEP`, and
 * To do always has something waiting.
 * Returns a new board; the one given is left as it was.
 */
export function stepBoard(board: Board, random: () => number): Board {
  const open = board.tiles.filter((tile) => tile.lane < DONE);
  const pool = moversOf(board, open);
  const mover = pool[pick(random, pool.length)];
  if (!mover) return board;

  // The mover goes to the end, so each lane lists its tiles as they came.
  const moved = [
    ...board.tiles.filter((tile) => tile !== mover),
    { ...mover, lane: mover.lane + 1 },
  ];
  const done = moved.filter((tile) => tile.lane === DONE);
  if (done.length <= DONE_KEEP) return { tiles: moved, next: board.next };

  const shipped = done[0];
  const kept = moved.filter((tile) => tile !== shipped);
  return {
    tiles: [...kept, tileOf(board.next, 0, random, kept)],
    next: board.next + 1,
  };
}

/**
 * The tiles that may move this step: one whose next lane has room (Done
 * always has, since it ships), and not the last tile in To do. When To do is
 * full one of its tiles goes, so a tile arriving there will fit. With no
 * such tile, any open one may move.
 */
function moversOf(board: Board, open: readonly BoardTile[]): readonly BoardTile[] {
  const count = (lane: number) => board.tiles.filter((tile) => tile.lane === lane).length;
  const fits = open.filter(
    (tile) =>
      (tile.lane + 1 === DONE || count(tile.lane + 1) < LANE_KEEP) &&
      !(tile.lane === 0 && count(0) <= 1),
  );
  const fromTodo = fits.filter((tile) => tile.lane === 0);
  if (count(0) >= LANE_KEEP && fromTodo.length > 0) return fromTodo;
  return fits.length > 0 ? fits : open;
}

/**
 * A tile moved by hand: dropped on a lane. It goes to the end of that lane
 * if the lane has room (Done always has, since it ships). Dropped on Done
 * past what it keeps, Done's oldest other tile ships and a new one arrives
 * in To do, as when the board moves itself; so that drop is refused too
 * while To do has no room for it. Anything else (no such tile, its own
 * lane, a full lane, a lane that is not there) leaves the board as it was. Returns a new board; the one given is left as it was.
 */
export function moveTile(board: Board, id: number, lane: number, random: () => number): Board {
  const tile = board.tiles.find((each) => each.id === id);
  if (!tile || tile.lane === lane || !Number.isInteger(lane) || lane < 0 || lane > DONE) {
    return board;
  }
  if (lane !== DONE && laneOf(board, lane).length >= LANE_KEEP) return board;

  const moved = [...board.tiles.filter((each) => each !== tile), { ...tile, lane }];
  const done = moved.filter((each) => each.lane === DONE);
  if (done.length <= DONE_KEEP) return { tiles: moved, next: board.next };

  if (moved.filter((each) => each.lane === 0).length >= LANE_KEEP) return board;
  const shipped = done[0];
  const kept = moved.filter((each) => each !== shipped);
  return {
    tiles: [...kept, tileOf(board.next, 0, random, kept)],
    next: board.next + 1,
  };
}

/** The tiles in a lane, in the order they arrived there. */
export function laneOf(board: Board, lane: number): readonly BoardTile[] {
  return board.tiles.filter((tile) => tile.lane === lane);
}

/** The ids on `before` that are gone from `after`: the tiles just shipped. */
export function shippedBetween(before: Board, after: Board): readonly number[] {
  const kept = new Set(after.tiles.map((tile) => tile.id));
  return before.tiles.flatMap((tile) => (kept.has(tile.id) ? [] : [tile.id]));
}
