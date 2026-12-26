/**
 * Catching up one card at a time (features/inbox/catch-up-deck.tsx): the
 * inbox's unread entries dealt as a stack, what needs you first, and each
 * marked done, snoozed or opened in turn. The last move is held, not sent,
 * so Undo puts its card back on top with nothing to take back from the
 * server; the next move, or closing the deck, sends it. No React, so it is
 * tested alone.
 */

import { localToday } from './due-date.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
import { groupInbox, splitInbox } from './inbox-tabs.ts';
import { isSnoozeKey, isUndoKey } from './list-keys.ts';
import type { Rankable } from './priority-inbox.ts';

/** What a card is made from: an inbox entry, as the list carries it. */
export type CardItem = Rankable & {
  workspaceId: string | null;
  payload: Rankable['payload'] & {
    issueId?: string;
    issueKey?: string | null;
    issueTitle?: string | null;
    title?: string;
    workspaceName?: string | null;
    conversationId?: string;
    channelId?: string;
    threadId?: string;
    postId?: string;
    releaseId?: string;
    cycleId?: string;
  };
};

/** One card: the entry it shows, and every entry it stands for (comments on one issue fold). */
export type CatchUpCard<T> = {
  /** The newest entry's id, which names the card. */
  id: string;
  ids: readonly string[];
  item: T;
  /** Older entries folded under it. */
  more: number;
};

/**
 * The cards to deal: every unread entry not waiting under Later, Priority's
 * first in its order (most pressing first), then Other's, newest first, as
 * the inbox's tabs show them. Comments on one issue are one card.
 */
export function catchUpCards<T extends CardItem>(
  items: readonly T[],
  now: number = Date.now(),
  today: string = localToday(new Date(now)),
): CatchUpCard<T>[] {
  const split = splitInbox(items, now, today);
  const unread = [...split.priority.items, ...split.other.items].filter((item) => !item.readAt);
  return groupInbox(unread).map(({ lead, rest }) => ({
    id: lead.id,
    ids: [lead.id, ...rest.map((one) => one.id)],
    item: lead,
    more: rest.length,
  }));
}

/** Where a card is from: the kind of place, and its name when it has one worth saying. */
export type CardPlace = { area: string; name: string | null };

/** A place as a rule finds it: the kind named by its message key. */
type FoundPlace = { area: MessageKey; name: string | null };

type PlaceRule = (item: CardItem) => FoundPlace | null;

/** First match wins, most particular first, as notificationHref picks where it leads. */
const PLACE_RULES: readonly PlaceRule[] = [
  // A direct conversation names no one here: the headline says who.
  ({ payload }) => (payload.conversationId ? { area: 'deck.area.direct', name: null } : null),
  ({ kind, payload }) =>
    kind === 'invitation'
      ? { area: 'deck.area.workspaces', name: payload.workspaceName ?? null }
      : null,
  ({ kind, payload }) =>
    kind === 'export' ? { area: 'deck.area.people', name: payload.workspaceName ?? null } : null,
  ({ kind, payload }) =>
    kind === 'triage_arrival'
      ? { area: 'deck.area.triage', name: payload.issueTitle ?? payload.issueKey ?? null }
      : null,
  ({ payload }) =>
    payload.issueId || payload.issueKey
      ? { area: 'deck.area.issue', name: payload.issueTitle ?? payload.issueKey ?? null }
      : null,
  ({ payload }) =>
    payload.channelId ? { area: 'deck.area.chat', name: payload.title ?? null } : null,
  ({ payload }) =>
    payload.threadId ? { area: 'deck.area.spaces', name: payload.title ?? null } : null,
  ({ kind, payload }) =>
    payload.postId || kind === 'story_reply' ? { area: 'deck.area.feed', name: null } : null,
  ({ kind, payload }) =>
    kind === 'meeting' || kind === 'meeting_soon'
      ? { area: 'deck.area.calendar', name: payload.title ?? null }
      : null,
  ({ kind, payload }) =>
    payload.releaseId || kind === 'release_due'
      ? { area: 'deck.area.releases', name: payload.title ?? null }
      : null,
  ({ kind, payload }) =>
    payload.cycleId || kind === 'cycle_ending'
      ? { area: 'deck.area.cycle', name: payload.title ?? null }
      : null,
  ({ kind, payload }) =>
    kind === 'update_draft' ? { area: 'deck.area.board', name: payload.title ?? null } : null,
];

/**
 * Where a card is from, in the reader's language, or null for something
 * about no one place (a suggestion).
 */
export function cardPlace(item: CardItem, locale: Locale = 'en'): CardPlace | null {
  for (const rule of PLACE_RULES) {
    const place = rule(item);
    if (place) return { area: translate(locale, place.area), name: place.name };
  }
  return null;
}

/** What can be done to a card and taken back: done (read), or snoozed. */
export type DeckAction = 'done' | 'snooze';

/** One card acted on. */
export type DeckMove = { readonly card: string; readonly action: DeckAction };

/**
 * A deck: its cards in the order dealt, the moves made so far, and whether
 * the last move is still held (not sent, so Undo can take it back).
 */
export type Deck = {
  readonly cards: readonly string[];
  readonly moves: readonly DeckMove[];
  readonly held: boolean;
};

export function newDeck(cards: readonly string[]): Deck {
  return { cards: [...cards], moves: [], held: false };
}

/** The cards not yet acted on that are still in the inbox (`present`), in order. */
function cardsLeft(deck: Deck, present: ReadonlySet<string>): string[] {
  const acted = new Set(deck.moves.map((move) => move.card));
  return deck.cards.filter((card) => !acted.has(card) && present.has(card));
}

/** The card on top, or null at the end. */
export function topCard(deck: Deck, present: ReadonlySet<string>): string | null {
  return cardsLeft(deck, present)[0] ?? null;
}

/** The card peeking out behind the top one, or null. */
export function peekCard(deck: Deck, present: ReadonlySet<string>): string | null {
  return cardsLeft(deck, present)[1] ?? null;
}

/** Where the top card is in the deck ("3 of 12"), or null at the end. */
export function deckPosition(
  deck: Deck,
  present: ReadonlySet<string>,
): { at: number; of: number } | null {
  const left = cardsLeft(deck, present).length;
  if (left === 0) return null;
  return { at: deck.moves.length + 1, of: deck.moves.length + left };
}

export function positionLine(
  { at, of }: { at: number; of: number },
  locale: Locale = 'en',
): string {
  return translate(locale, 'deck.position', { at, of });
}

/**
 * The top card done or snoozed: the deck moves on and holds this move;
 * `settle` is the one held before it, to send now that it can no longer
 * be taken back. Nothing on top, nothing changes.
 */
export function actOn(
  deck: Deck,
  action: DeckAction,
  present: ReadonlySet<string>,
): { deck: Deck; move: DeckMove | null; settle: DeckMove | null } {
  const card = topCard(deck, present);
  if (!card) return { deck, move: null, settle: null };
  const move = { card, action };
  return {
    deck: { ...deck, moves: [...deck.moves, move], held: true },
    move,
    settle: deck.held ? (deck.moves.at(-1) ?? null) : null,
  };
}

/** Undo: the held move taken back, its card on top again. Only the last, and only once. */
export function undoLast(deck: Deck): { deck: Deck; back: DeckMove | null } {
  const back = deck.held ? (deck.moves.at(-1) ?? null) : null;
  if (!back) return { deck, back: null };
  return { deck: { ...deck, moves: deck.moves.slice(0, -1), held: false }, back };
}

/** The deck closed (or a card opened): the held move, to send now. */
export function settleDeck(deck: Deck): { deck: Deck; settle: DeckMove | null } {
  const settle = deck.held ? (deck.moves.at(-1) ?? null) : null;
  return { deck: settle ? { ...deck, held: false } : deck, settle };
}

/** What a key does on the deck. */
export type DeckKey = DeckAction | 'open' | 'undo';

/**
 * Right or E for done, left or H to snooze (as the inbox list has E and H),
 * Enter to open, Z to take the last back. Escape closes, as any dialog.
 */
export function deckKey(key: string): DeckKey | null {
  if (key === 'ArrowRight' || key === 'e' || key === 'E') return 'done';
  if (key === 'ArrowLeft' || isSnoozeKey(key)) return 'snooze';
  if (key === 'Enter') return 'open';
  return isUndoKey(key) ? 'undo' : null;
}
