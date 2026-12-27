import { plainWords, UNREAD_SHOWN_MAX } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The rooms as tabs across the top of the chat, as a browser holds its
 * pages: each room once, #general always first, then the rooms you pinned
 * in the order you pinned them, then rooms with messages waiting (most
 * first), then the quiet ones by name, and muted rooms last. What a tab
 * says of itself comes in the language asked for.
 */

/** The room every workspace has; it never moves from the front. */
export const HOME_ROOM = 'general';

export type RoomTab = {
  id: string;
  name: string;
  /** Messages waiting, 0 for the open room and for muted ones. */
  waiting: number;
  /** The count as shown on its badge, or null for none. */
  badge: string | null;
  muted: boolean;
  pinned: boolean;
  here: boolean;
  /** What a screen reader hears for it. */
  label: string;
  /** The room's topic, for the preview on hover. */
  topic: string | null;
  /** What the preview says under the name: "3 unread", "Pinned", "Muted". */
  facts: string[];
};

type Facts = { waiting: number; muted: boolean; here: boolean; pinned: boolean };

function badgeOf(waiting: number): string | null {
  if (waiting <= 0) return null;
  return waiting >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : String(waiting);
}

function labelOf(name: string, tab: Facts, locale: Locale) {
  const parts = [`#${name}`];
  if (tab.here) parts.push(translate(locale, 'chat.tab.open'));
  if (tab.pinned) parts.push(translate(locale, 'chat.tab.pinned'));
  if (tab.muted) parts.push(translate(locale, 'chat.tab.muted'));
  if (tab.waiting > 0) {
    parts.push(translate(locale, 'chat.tab.unread', { count: badgeOf(tab.waiting) ?? '' }));
  }
  return parts.join(', ');
}

/**
 * A room's name in the list of every room: its label without "open", since
 * the list ticks the open room.
 */
export function listedLabelOf(tab: Pick<RoomTab, 'label'>, locale: Locale = 'en'): string {
  const open = translate(locale, 'chat.tab.open');
  return tab.label
    .split(', ')
    .filter((part) => part !== open)
    .join(', ');
}

/** The short facts on a room's preview, most telling first. */
function factsOf(tab: Facts, locale: Locale) {
  const facts: string[] = [];
  if (tab.waiting > 0) {
    facts.push(translate(locale, 'chat.tab.unread', { count: badgeOf(tab.waiting) ?? '' }));
  }
  if (tab.here) facts.push(translate(locale, 'chat.fact.open'));
  if (tab.pinned) facts.push(translate(locale, 'chat.fact.pinned'));
  if (tab.muted) facts.push(translate(locale, 'chat.fact.muted'));
  return facts;
}

export function roomTabs(
  rooms: readonly { id: string; name: string; topic?: string | null }[],
  unread: ReadonlyMap<string, number>,
  muted: ReadonlySet<string>,
  openId: string | null,
  pinned: readonly string[],
  locale: Locale = 'en',
): RoomTab[] {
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
      ...facts,
      badge: badgeOf(waiting),
      label: labelOf(room.name, facts, locale),
      topic: room.topic?.trim() || null,
      facts: factsOf(facts, locale),
    };
  });
}

const HOME = 0;
const PINNED = 1;
const WAITING = 2;
const QUIET = 3;
const MUTED = 4;

function rankOf(tab: RoomTab): number {
  if (tab.name === HOME_ROOM) return HOME;
  if (tab.pinned) return PINNED;
  if (tab.muted) return MUTED;
  return tab.waiting > 0 ? WAITING : QUIET;
}

/** The tabs' order: home, pinned as pinned, waiting most first, quiet by name, muted last. */
export function tabOrder(tabs: readonly RoomTab[], pinned: readonly string[]): RoomTab[] {
  const byName = (a: RoomTab, b: RoomTab) => a.name.localeCompare(b.name);
  return [...tabs].sort((a, b) => {
    const rank = rankOf(a) - rankOf(b);
    if (rank !== 0) return rank;
    if (rankOf(a) === PINNED) return pinned.indexOf(a.id) - pinned.indexOf(b.id);
    if (rankOf(a) === WAITING) return b.waiting - a.waiting || byName(a, b);
    return byName(a, b);
  });
}

/**
 * The order held while a pointer or the focus is on the tabs, so a room
 * does not slide from under a click as messages arrive; a room made
 * meanwhile goes at the end.
 */
export function heldOrder(tabs: readonly RoomTab[], held: readonly string[] | null): RoomTab[] {
  if (!held) return [...tabs];
  const at = (tab: RoomTab) => {
    const index = held.indexOf(tab.id);
    return index < 0 ? held.length : index;
  };
  return [...tabs].sort((a, b) => at(a) - at(b));
}

/**
 * The rooms a "Find a room" box keeps: every one while it is empty, else
 * those whose name or topic holds the words (any case, a leading # left
 * off), the name matches first, each group in the order given.
 */
export function roomsMatching(tabs: readonly RoomTab[], query: string): RoomTab[] {
  const words = query.trim().replace(/^#/, '').toLowerCase();
  if (!words) return [...tabs];
  const byName = tabs.filter((tab) => tab.name.toLowerCase().includes(words));
  const byTopic = tabs.filter(
    (tab) => !byName.includes(tab) && (tab.topic ?? '').toLowerCase().includes(words),
  );
  return [...byName, ...byTopic];
}

/** Longer than this and the preview of a room's last message is cut. */
const PREVIEW_MAX = 90;

/**
 * A room's last message as its preview says it: the writer's first name (or
 * "You" for the reader's own, given `myId`) and the words, cut short with an
 * ellipsis, or that it was a picture; in the language asked for.
 */
export function previewOf(
  message: { authorId?: string; authorName: string; body: string; image: unknown },
  myId: string | null = null,
  locale: Locale = 'en',
): string {
  const mine = myId !== null && message.authorId === myId;
  const who = mine
    ? translate(locale, 'chat.preview.you')
    : message.authorName.trim().split(/\s+/)[0] || translate(locale, 'chat.preview.someone');
  const words = plainWords(message.body).replace(/\s+/g, ' ').trim();
  if (!words) {
    // Your own reads as one phrase, since a language may say it with the verb alone.
    if (mine) {
      return translate(locale, message.image ? 'chat.preview.youPicture' : 'chat.preview.youWrote');
    }
    return translate(locale, message.image ? 'chat.preview.picture' : 'chat.preview.wrote', {
      who,
    });
  }
  const cut = words.length > PREVIEW_MAX ? `${words.slice(0, PREVIEW_MAX - 1).trimEnd()}…` : words;
  return `${who}: ${cut}`;
}

/**
 * The room a step before (-1) or after (1) the open one, along the tabs in
 * the order they are shown, round from the last to the first; from the
 * first when none is open. Null with fewer than two rooms.
 */
export function stepRoom(
  order: readonly string[],
  openId: string | null,
  by: 1 | -1,
): string | null {
  if (order.length === 0 || (order.length === 1 && order[0] === openId)) return null;
  const here = openId === null ? -1 : order.indexOf(openId);
  if (here === -1) return order[0] ?? null;
  return order[(here + by + order.length) % order.length] ?? null;
}
