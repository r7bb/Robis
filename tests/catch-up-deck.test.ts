import { describe, expect, test } from 'bun:test';
import {
  actOn,
  type CardItem,
  cardPlace,
  catchUpCards,
  deckKey,
  deckPosition,
  newDeck,
  peekCard,
  positionLine,
  settleDeck,
  topCard,
  undoLast,
} from '@robis/web/lib/catch-up-deck.ts';

/** Catching up one card at a time: the deck's order, its moves, and taking the last one back. */

const NOW = Date.parse('2026-12-23T12:00:00Z');
const TODAY = '2026-12-23';

function item(id: string, over: Partial<CardItem> = {}): CardItem {
  return {
    id,
    kind: 'mention',
    workspaceId: 'w1',
    readAt: null,
    snoozedUntil: null,
    createdAt: '2026-12-23T10:00:00Z',
    issue: null,
    payload: {},
    ...over,
  };
}

const ALL = new Set(['a', 'b', 'c']);

describe('the cards a deck is dealt', () => {
  test('one for each unread entry, read and snoozed ones left out', () => {
    const cards = catchUpCards(
      [
        item('a'),
        item('read', { readAt: '2026-12-23T11:00:00Z' }),
        item('later', { snoozedUntil: '2026-12-24T09:00:00Z' }),
        item('b', { kind: 'space_reply' }),
      ],
      NOW,
      TODAY,
    );
    expect(cards.map((card) => card.id)).toEqual(['a', 'b']);
  });

  test('one snoozed whose time has come is back, and dealt', () => {
    const cards = catchUpCards(
      [item('back', { snoozedUntil: '2026-12-23T09:00:00Z' })],
      NOW,
      TODAY,
    );
    expect(cards.map((card) => card.id)).toEqual(['back']);
  });

  test('what needs you comes before what is good to know', () => {
    const cards = catchUpCards(
      [
        item('comment', { kind: 'issue_comment', createdAt: '2026-12-23T11:30:00Z' }),
        item('mention', { kind: 'mention', createdAt: '2026-12-23T09:00:00Z' }),
      ],
      NOW,
      TODAY,
    );
    expect(cards.map((card) => card.id)).toEqual(['mention', 'comment']);
  });

  test('comments on one issue are one card, carrying every id', () => {
    const cards = catchUpCards(
      [
        item('c2', { kind: 'issue_comment', payload: { issueId: 'i1' } }),
        item('c1', { kind: 'issue_comment', payload: { issueId: 'i1' } }),
      ],
      NOW,
      TODAY,
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]!.ids).toEqual(['c2', 'c1']);
    expect(cards[0]!.more).toBe(1);
  });

  test('nothing unread deals nothing', () => {
    expect(catchUpCards([], NOW, TODAY)).toEqual([]);
  });
});

describe('where a card is from', () => {
  test('an issue by its title, a room or thread by its name', () => {
    expect(
      cardPlace(item('a', { payload: { issueId: 'i', issueKey: 'REL-4', issueTitle: 'Fix it' } })),
    ).toEqual({ area: 'Issue', name: 'Fix it' });
    expect(cardPlace(item('a', { payload: { issueId: 'i', issueKey: 'REL-4' } }))).toEqual({
      area: 'Issue',
      name: 'REL-4',
    });
    expect(cardPlace(item('a', { payload: { channelId: 'c', title: '#design' } }))).toEqual({
      area: 'Chat',
      name: '#design',
    });
    expect(cardPlace(item('a', { payload: { threadId: 't', title: 'Why Bun' } }))).toEqual({
      area: 'Spaces',
      name: 'Why Bun',
    });
  });

  test('a direct message never names its words, a post is on the feed', () => {
    expect(cardPlace(item('a', { payload: { conversationId: 'x', title: 'Ana' } }))).toEqual({
      area: 'Direct messages',
      name: null,
    });
    expect(cardPlace(item('a', { payload: { postId: 'p' } }))).toEqual({
      area: 'Feed',
      name: null,
    });
  });

  test('a meeting is on the calendar; something about no one place says nothing', () => {
    expect(cardPlace(item('a', { kind: 'meeting', payload: { title: 'Stand-up' } }))).toEqual({
      area: 'Calendar',
      name: 'Stand-up',
    });
    expect(cardPlace(item('a', { kind: 'nudge', workspaceId: null }))).toBeNull();
  });

  test('in Spanish, the kind of place is named as the sidebar names it', () => {
    expect(cardPlace(item('a', { payload: { issueId: 'i', issueTitle: 'Fix it' } }), 'es')).toEqual(
      { area: 'Tarea', name: 'Fix it' },
    );
    expect(cardPlace(item('a', { payload: { conversationId: 'x' } }), 'es')).toEqual({
      area: 'Mensajes directos',
      name: null,
    });
    expect(cardPlace(item('a', { payload: { postId: 'p' } }), 'es')?.area).toBe('Novedades');
    expect(cardPlace(item('a', { kind: 'meeting', payload: {} }), 'es')?.area).toBe('Calendario');
  });
});

describe('going through the deck', () => {
  test('the top card, the one behind it, and where you are', () => {
    const deck = newDeck(['a', 'b', 'c']);
    expect(topCard(deck, ALL)).toBe('a');
    expect(peekCard(deck, ALL)).toBe('b');
    expect(deckPosition(deck, ALL)).toEqual({ at: 1, of: 3 });
    expect(positionLine({ at: 3, of: 12 })).toBe('3 of 12');
    expect(positionLine({ at: 3, of: 12 }, 'es')).toBe('3 de 12');
  });

  test('acting on the top card moves on, and holds that move for Undo', () => {
    const { deck, move, settle } = actOn(newDeck(['a', 'b', 'c']), 'done', ALL);
    expect(move).toEqual({ card: 'a', action: 'done' });
    expect(settle).toBeNull();
    expect(topCard(deck, ALL)).toBe('b');
    expect(deckPosition(deck, ALL)).toEqual({ at: 2, of: 3 });
    expect(deck.held).toBe(true);
  });

  test('the next move settles the one before: only the last can be taken back', () => {
    const first = actOn(newDeck(['a', 'b', 'c']), 'done', ALL);
    const second = actOn(first.deck, 'snooze', ALL);
    expect(second.settle).toEqual({ card: 'a', action: 'done' });
    expect(second.move).toEqual({ card: 'b', action: 'snooze' });
    expect(topCard(second.deck, ALL)).toBe('c');
  });

  test('Undo puts the last card back on top, sending nothing', () => {
    const acted = actOn(newDeck(['a', 'b']), 'snooze', ALL).deck;
    const { deck, back } = undoLast(acted);
    expect(back).toEqual({ card: 'a', action: 'snooze' });
    expect(topCard(deck, ALL)).toBe('a');
    expect(deckPosition(deck, ALL)).toEqual({ at: 1, of: 2 });
    expect(deck.held).toBe(false);
  });

  test('Undo twice takes back only once, and nothing before a first move', () => {
    const once = undoLast(actOn(newDeck(['a', 'b']), 'done', ALL).deck).deck;
    expect(undoLast(once).back).toBeNull();
    expect(undoLast(newDeck(['a'])).back).toBeNull();
  });

  test('closing settles what is held, once', () => {
    const acted = actOn(newDeck(['a', 'b']), 'done', ALL).deck;
    const closed = settleDeck(acted);
    expect(closed.settle).toEqual({ card: 'a', action: 'done' });
    expect(settleDeck(closed.deck).settle).toBeNull();
  });

  test('a card gone from the inbox meanwhile is passed over and not counted', () => {
    const deck = newDeck(['a', 'b', 'c']);
    const present = new Set(['a', 'c']);
    expect(peekCard(deck, present)).toBe('c');
    expect(deckPosition(deck, present)).toEqual({ at: 1, of: 2 });
  });

  test('the end: no top card, no position, and acting does nothing', () => {
    const deck = actOn(newDeck(['a']), 'done', ALL).deck;
    expect(topCard(deck, ALL)).toBeNull();
    expect(deckPosition(deck, ALL)).toBeNull();
    const again = actOn(deck, 'done', ALL);
    expect(again.move).toBeNull();
    expect(again.settle).toBeNull();
    expect(again.deck).toBe(deck);
  });

  test('a deck is never changed in place', () => {
    const deck = newDeck(['a', 'b']);
    actOn(deck, 'done', ALL);
    expect(deck.moves).toEqual([]);
    expect(deck.held).toBe(false);
  });
});

describe('keys on the deck', () => {
  test('right or E is done, left or H snoozes, Enter opens, Z takes back', () => {
    expect(deckKey('ArrowRight')).toBe('done');
    expect(deckKey('e')).toBe('done');
    expect(deckKey('E')).toBe('done');
    expect(deckKey('ArrowLeft')).toBe('snooze');
    expect(deckKey('h')).toBe('snooze');
    expect(deckKey('Enter')).toBe('open');
    expect(deckKey('z')).toBe('undo');
  });

  test('anything else is left alone', () => {
    expect(deckKey('Tab')).toBeNull();
    expect(deckKey('ArrowDown')).toBeNull();
    expect(deckKey(' ')).toBeNull();
  });
});
