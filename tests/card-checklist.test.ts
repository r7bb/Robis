import { describe, expect, test } from 'bun:test';
import { cardChecklist } from '@robis/web/features/board/card-checklist.ts';

describe('a card’s checklist count', () => {
  test('comes from the board list when the card has no words of its own', () => {
    expect(cardChecklist({ checklist: { done: 2, total: 4 } })).toEqual({ done: 2, total: 4 });
    expect(cardChecklist({ checklist: null })).toBeNull();
    expect(cardChecklist({})).toBeNull();
  });

  test('a description the card carries counts first, so a tick shows at once', () => {
    const issue = { description: '- [x] One\n- [x] Two', checklist: { done: 1, total: 2 } };
    expect(cardChecklist(issue)).toEqual({ done: 2, total: 2 });
    expect(cardChecklist({ description: null, checklist: { done: 1, total: 2 } })).toBeNull();
  });
});
