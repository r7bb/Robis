import { BROADCAST_ROOMS_MAX } from '@robis/shared/limits';
import { fold } from '../../lib/fold.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Also send to: the same words to other rooms besides the one they are
 * written in (an announcement, or one heads-up to a few teams). The rooms
 * are picked for the next message and kept to the room they were picked
 * in; a reply or a poll belongs to this room alone, so while one is being
 * written the picks are set aside, and the box says so.
 */

/** Rooms besides this one: ten in all, this one among them. */
export const ALSO_TO_MAX = BROADCAST_ROOMS_MAX - 1;

type Room = { id: string; name: string };

/** Every room but this one, by name. */
export function otherRooms<R extends Room>(rooms: readonly R[], here: string): R[] {
  return rooms.filter((room) => room.id !== here).sort((a, b) => a.name.localeCompare(b.name));
}

/** The rooms whose names hold the words typed, a leading # aside. */
export function findRooms<R extends Room>(rooms: readonly R[], query: string): readonly R[] {
  const words = fold(query.trim().replace(/^#/, ''));
  if (!words) return rooms;
  return rooms.filter((room) => fold(room.name).includes(words));
}

/** Picks a room, or lets it go; a pick past the most is refused, as the same list. */
export function togglePick(picked: readonly string[], id: string): readonly string[] {
  if (picked.includes(id)) return picked.filter((pick) => pick !== id);
  if (picked.length >= ALSO_TO_MAX) return picked;
  return [...picked, id];
}

/**
 * Room names as a sentence: "#a", "#a and #b", "#a, #b and #c" (or "#a or
 * #b" after a "not"), the joining word in the language asked for. A name
 * not known yet is left out, never a bare "#".
 */
export function roomList(
  names: readonly string[],
  joiner: 'and' | 'or' = 'and',
  locale: Locale = 'en',
): string {
  const tagged = names.filter((name) => name.length > 0).map((name) => `#${name}`);
  if (tagged.length < 2) return tagged.join('');
  const word = translate(locale, joiner === 'and' ? 'chat.and' : 'chat.or');
  return `${tagged.slice(0, -1).join(', ')} ${word} ${tagged.at(-1)}`;
}

/** Rooms as they were picked, in the room they were picked in. */
export type AlsoSendPicks = { from: string | null; picked: readonly string[] };

/**
 * Where the box's next message goes: this room first, then each picked
 * room that still exists. Not offered while a reply or a poll is being
 * written; picks then wait, with a note saying where the words go.
 */
export function alsoSendState<R extends Room>(
  picks: AlsoSendPicks,
  at: { here: string; rooms: readonly R[]; replying: boolean; pollOpen: boolean },
  locale: Locale = 'en',
) {
  const byId = new Map(at.rooms.map((room) => [room.id, room]));
  const picked =
    picks.from === at.here
      ? picks.picked.flatMap((id) => (id === at.here ? [] : (byId.get(id) ?? [])))
      : [];
  const heldBy = at.replying ? 'chat.also.replyOnly' : at.pollOpen ? 'chat.also.pollOnly' : null;
  if (heldBy) {
    const note =
      picked.length > 0
        ? translate(locale, heldBy, {
            rooms: roomList(
              picked.map((room) => room.name),
              'or',
              locale,
            ),
          })
        : null;
    return { offered: false, picked, channelIds: [at.here], note };
  }
  return {
    offered: true,
    picked,
    channelIds: [at.here, ...picked.map((room) => room.id)],
    note: null,
  };
}
