import { UNREAD_SHOWN_MAX } from '@robis/shared';

/**
 * The bar of rooms across the top of the chat: every room in the list's
 * own order (so none jumps as messages arrive), with what waits in each,
 * so a quiet #general is not missed while you sit in another room.
 */

/** Fewer rooms than this and the name at the top says all there is. */
export const ROOM_BAR_FROM = 2;

export type RoomPill = {
  id: string;
  name: string;
  /** Messages waiting, 0 for the open room and for muted ones. */
  waiting: number;
  /** The count as shown on its badge, or null for none. */
  badge: string | null;
  muted: boolean;
  here: boolean;
  /** What a screen reader hears for it. */
  label: string;
};

function badgeOf(waiting: number): string | null {
  if (waiting <= 0) return null;
  return waiting >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : String(waiting);
}

function labelOf(name: string, pill: { waiting: number; muted: boolean; here: boolean }) {
  const parts = [`#${name}`];
  if (pill.here) parts.push('open');
  if (pill.muted) parts.push('muted');
  if (pill.waiting > 0) parts.push(`${badgeOf(pill.waiting)} unread`);
  return parts.join(', ');
}

export function roomPills(
  rooms: readonly { id: string; name: string }[],
  unread: ReadonlyMap<string, number>,
  muted: ReadonlySet<string>,
  openId: string | null,
): RoomPill[] {
  return rooms.map((room) => {
    const here = room.id === openId;
    const isMuted = muted.has(room.id);
    const waiting = here || isMuted ? 0 : Math.max(0, unread.get(room.id) ?? 0);
    const facts = { waiting, muted: isMuted, here };
    return {
      id: room.id,
      name: room.name,
      ...facts,
      badge: badgeOf(waiting),
      label: labelOf(room.name, facts),
    };
  });
}

/** How many other rooms have messages waiting, for the bar's own name. */
export function roomsWithNews(pills: readonly RoomPill[]): number {
  return pills.filter((pill) => pill.waiting > 0).length;
}
