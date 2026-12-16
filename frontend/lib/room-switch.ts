/**
 * The rooms the phone's Chat tab offers when held: the ones with messages
 * waiting first, most waiting at the top, then the rest by name, so the
 * room to go to next is a hold and a tap away.
 */

/** The most rooms the menu lists; the one open always among them. */
export const ROOMS_SHOWN = 10;

type Room = { id: string; name: string };
export type RoomChoice = {
  id: string;
  label: string;
  group: 'Waiting' | 'Rooms';
  current: boolean;
};

function labelOf(name: string, waiting: number): string {
  return waiting > 0 ? `#${name}, ${waiting > 99 ? '99+' : waiting} new` : `#${name}`;
}

/** The rooms to offer, cut to the most shown, with the one open marked and kept. */
export function roomsToSwitch(
  rooms: readonly Room[],
  waiting: ReadonlyMap<string, number>,
  currentId: string | null,
): RoomChoice[] {
  const count = (room: Room) => waiting.get(room.id) ?? 0;
  const ordered = [...rooms].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
  const choices = ordered.map((room): RoomChoice => {
    const many = count(room);
    return {
      id: room.id,
      label: labelOf(room.name, many),
      group: many > 0 ? 'Waiting' : 'Rooms',
      current: room.id === currentId,
    };
  });
  if (choices.length <= ROOMS_SHOWN) return choices;
  const kept = choices.slice(0, ROOMS_SHOWN);
  const current = choices.find((room) => room.current);
  if (!current || kept.includes(current)) return kept;
  return [...kept.slice(0, ROOMS_SHOWN - 1), current];
}
