import { UNREAD_SHOWN_MAX } from '@robis/shared';

/**
 * The rooms down the side of the chat, as Discord lists its channels: each
 * room once, #general fixed at the top, then the rooms you pinned in the
 * order you pinned them, then rooms with messages waiting (most first),
 * then the quiet ones by name, and muted rooms last.
 */

/** The room every workspace has; it never moves from the top. */
export const HOME_ROOM = 'general';

/** From this panel width the rail shows names; narrower, just each room's letters. */
const RAIL_NAMES_FROM = 520;

export type RailMode = 'names' | 'letters';

export type RoomTile = {
  id: string;
  name: string;
  /** One or two letters standing for the room when names do not fit. */
  letters: string;
  /** Messages waiting, 0 for the open room and for muted ones. */
  waiting: number;
  /** The count as shown on its badge, or null for none. */
  badge: string | null;
  muted: boolean;
  pinned: boolean;
  here: boolean;
  /** What a screen reader hears for it. */
  label: string;
  /** The room's topic, for the card on hover. */
  topic: string | null;
  /** What the card on hover says under the name: "3 unread", "Pinned", "Muted". */
  facts: string[];
};

/** Names from the panel's measured width; letters until it is measured, as most panels are narrow. */
export function railMode(width: number | null): RailMode {
  return width !== null && width >= RAIL_NAMES_FROM ? 'names' : 'letters';
}

/** "design-system" is DS, "general" is Ge: the first letter of up to two words, or two of one. */
export function lettersOf(name: string): string {
  const words = name.split(/[-_\s.]+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
  const word = words[0] ?? name;
  return `${word.slice(0, 1).toUpperCase()}${word.slice(1, 2)}`;
}

function badgeOf(waiting: number): string | null {
  if (waiting <= 0) return null;
  return waiting >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : String(waiting);
}

function labelOf(
  name: string,
  tile: { waiting: number; muted: boolean; here: boolean; pinned: boolean },
) {
  const parts = [`#${name}`];
  if (tile.here) parts.push('open');
  if (tile.pinned) parts.push('pinned');
  if (tile.muted) parts.push('muted');
  if (tile.waiting > 0) parts.push(`${badgeOf(tile.waiting)} unread`);
  return parts.join(', ');
}

/** The short facts on a room's hover card, most telling first. */
function factsOf(tile: { waiting: number; muted: boolean; here: boolean; pinned: boolean }) {
  const facts: string[] = [];
  if (tile.waiting > 0) facts.push(`${badgeOf(tile.waiting)} unread`);
  if (tile.here) facts.push('Open');
  if (tile.pinned) facts.push('Pinned');
  if (tile.muted) facts.push('Muted');
  return facts;
}

export function roomTiles(
  rooms: readonly { id: string; name: string; topic?: string | null }[],
  unread: ReadonlyMap<string, number>,
  muted: ReadonlySet<string>,
  openId: string | null,
  pinned: readonly string[],
): RoomTile[] {
  return rooms.map((room) => {
    const here = room.id === openId;
    const isMuted = muted.has(room.id);
    const waiting = here || isMuted ? 0 : Math.max(0, unread.get(room.id) ?? 0);
    const facts = {
      waiting,
      muted: isMuted,
      here,
      pinned: room.name !== HOME_ROOM && pinned.includes(room.id),
    };
    return {
      id: room.id,
      name: room.name,
      letters: lettersOf(room.name),
      ...facts,
      badge: badgeOf(waiting),
      label: labelOf(room.name, facts),
      topic: room.topic?.trim() || null,
      facts: factsOf(facts),
    };
  });
}

const HOME = 0;
const PINNED = 1;
const WAITING = 2;
const QUIET = 3;
const MUTED = 4;

function rankOf(tile: RoomTile): number {
  if (tile.name === HOME_ROOM) return HOME;
  if (tile.pinned) return PINNED;
  if (tile.muted) return MUTED;
  return tile.waiting > 0 ? WAITING : QUIET;
}

/** The rail's order: home, pinned as pinned, waiting most first, quiet by name, muted last. */
export function railOrder(tiles: readonly RoomTile[], pinned: readonly string[]): RoomTile[] {
  const byName = (a: RoomTile, b: RoomTile) => a.name.localeCompare(b.name);
  return [...tiles].sort((a, b) => {
    const rank = rankOf(a) - rankOf(b);
    if (rank !== 0) return rank;
    if (rankOf(a) === PINNED) return pinned.indexOf(a.id) - pinned.indexOf(b.id);
    if (rankOf(a) === WAITING) return b.waiting - a.waiting || byName(a, b);
    return byName(a, b);
  });
}

/**
 * The order held while a pointer or the focus is on the rail, so a room
 * does not slide from under a click as messages arrive; a room made
 * meanwhile goes at the end.
 */
export function heldOrder(tiles: readonly RoomTile[], held: readonly string[] | null): RoomTile[] {
  if (!held) return [...tiles];
  const at = (tile: RoomTile) => {
    const index = held.indexOf(tile.id);
    return index < 0 ? held.length : index;
  };
  return [...tiles].sort((a, b) => at(a) - at(b));
}

/** How many other rooms have messages waiting. */
export function roomsWithNews(tiles: readonly RoomTile[]): number {
  return tiles.filter((tile) => tile.waiting > 0).length;
}
