import { type MessageReaction, parseMessageMentions } from '@robis/shared';

/** Where "New" goes in a room, and how each quick reaction looks. No React, so it is tested alone. */

/** Each reaction's glyph and the name a screen reader says. */
export const MESSAGE_REACTION_FACES: Record<MessageReaction, { glyph: string; name: string }> = {
  ok: { glyph: '👍', name: 'Thumbs up' },
  love: { glyph: '❤️', name: 'Love' },
  laugh: { glyph: '😂', name: 'Laugh' },
  party: { glyph: '🎉', name: 'Party' },
  eyes: { glyph: '👀', name: 'Looking' },
  done: { glyph: '✅', name: 'Done' },
};

/** The first message someone else wrote after the reader's place, if any. */
export function firstUnread(
  messages: readonly { id: string; authorId: string; createdAt: string }[],
  since: string | null,
  me: string | null,
): string | null {
  if (since === null) return null;
  const after = Date.parse(since);
  return messages.find((m) => m.authorId !== me && Date.parse(m.createdAt) > after)?.id ?? null;
}

/**
 * The place a room is marked unread from: a millisecond before the message,
 * as the server keeps it, so "New" lands on that message.
 */
export function placeBefore(createdAt: string): string {
  return new Date(Date.parse(createdAt) - 1).toISOString();
}

/** Asked by the message box when Up is pressed in it empty: edit my newest message. */
export const EDIT_LAST_MESSAGE = 'robis:edit-last-message';

/**
 * Whether a message has words its author may change: a picture alone has
 * none, and a poll's question stays as people voted on it.
 */
export function hasEditableWords(message: { body: string; poll?: unknown }): boolean {
  return message.body !== '' && !message.poll;
}

/**
 * The newest message `me` wrote that has words to change, for Up in an
 * empty message box (as Slack has it); null when there is none. A picture
 * alone or a poll is passed over. `messages` is oldest first.
 */
export function lastOwnMessage(
  messages: readonly { id: string; authorId: string; body: string; poll?: unknown }[],
  me: string | null,
): string | null {
  if (!me) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.authorId === me && hasEditableWords(message)) return message.id;
  }
  return null;
}

/**
 * Up, alone, in an empty box: edit the last thing you wrote there (a chat
 * message, an issue comment), as Slack has it. With words in the box, Up
 * moves the caret as ever.
 */
export function isEditLastKey(
  event: { key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  body: string,
): boolean {
  return (
    event.key === 'ArrowUp' &&
    body === '' &&
    !event.shiftKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey
  );
}

/** The rooms other than the open one with messages waiting: what Mark all read marks. */
export function roomsWaiting(
  rooms: readonly { id: string }[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
): string[] {
  return rooms
    .filter((room) => room.id !== openId && (unread.get(room.id) ?? 0) > 0)
    .map((r) => r.id);
}

/**
 * The next room after the open one, in the list's order and round from
 * the top, with messages waiting; null when no other room has any.
 */
export function nextWaitingRoom(
  rooms: readonly { id: string }[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
): string | null {
  const here = rooms.findIndex((room) => room.id === openId);
  for (let step = 1; step <= rooms.length; step++) {
    const room = rooms[(here + step + rooms.length) % rooms.length]!;
    if (room.id !== openId && (unread.get(room.id) ?? 0) > 0) return room.id;
  }
  return null;
}

/** Asked by a reply's quote whose original is not loaded: find it further back. */
export const SEEK_MESSAGE = 'robis:seek-message';

/** How many older pages a quote looks back through before giving up (50 messages each). */
export const SEEK_PAGES_MAX = 20;

export type SeekStep = 'reveal' | 'load' | 'give-up';

/**
 * The next move in finding a message further back, after each page has
 * finished loading: show it once loaded; give up when a page failed, at the
 * room's start, or after looking far enough; otherwise load the next page.
 */
export function seekNext(state: {
  found: boolean;
  hasOlder: boolean;
  pagesTried: number;
  /** The last page asked for could not be loaded. */
  failed: boolean;
}): SeekStep {
  if (state.found) return 'reveal';
  if (state.failed || !state.hasOlder || state.pagesTried >= SEEK_PAGES_MAX) return 'give-up';
  return 'load';
}

/** Whether a message @names the reader (by `handle`, their username), as the server reads mentions. */
export function namesMe(body: string, handle: string | null): boolean {
  if (!handle) return false;
  return parseMessageMentions(body).includes(handle.toLowerCase());
}

/** Scrolled up further than this from the newest message, the way back is offered. */
export const JUMP_AFTER_PX = 300;

/** Whether the reader is up in the history, and how many messages came in since. */
export type JumpState = { away: boolean; fresh: number };

export type JumpEvent =
  | { type: 'scrolled'; away: boolean }
  | { type: 'arrived' }
  | { type: 'jumped' };

/**
 * The way back to the newest message, as Slack offers it: shown once the
 * reader is well up in the history, counting what has come in since; gone,
 * and the count with it, once they are back at the end. The same state comes
 * back when nothing changed, so a scroll does not redraw the room.
 */
export function jumpAfter(state: JumpState, event: JumpEvent): JumpState {
  if (event.type === 'jumped') return state.away || state.fresh ? { away: false, fresh: 0 } : state;
  if (event.type === 'arrived') return state.away ? { ...state, fresh: state.fresh + 1 } : state;
  if (event.away === state.away) return state;
  return event.away ? { ...state, away: true } : { away: false, fresh: 0 };
}
