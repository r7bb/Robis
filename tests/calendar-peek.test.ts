import { describe, expect, test } from 'bun:test';
import { joinLinkOf, peekPlace, repeatLine } from '@robis/web/features/calendar/peek-model.ts';

/** A meeting in the week opens a small card beside it, never off the screen. */

const view = { width: 1200, height: 800 };
const card = { width: 288, height: 220 };

describe('where a meeting’s card opens', () => {
  test('to the right of the block when there is room', () => {
    expect(peekPlace({ left: 300, top: 200, right: 420, bottom: 260 }, view, card)).toEqual({
      left: 428,
      top: 200,
    });
  });

  test('to its left near the right edge', () => {
    const at = peekPlace({ left: 1000, top: 200, right: 1120, bottom: 260 }, view, card);
    expect(at.left).toBe(1000 - 8 - 288);
  });

  test('kept inside the window top and bottom', () => {
    expect(peekPlace({ left: 300, top: 760, right: 420, bottom: 790 }, view, card).top).toBe(
      800 - 220 - 8,
    );
    expect(peekPlace({ left: 300, top: -40, right: 420, bottom: 10 }, view, card).top).toBe(8);
  });
});

describe('how a repeat is put', () => {
  test('counts from one', () => {
    expect(repeatLine(2, 8)).toEqual({ at: 3, count: 8 });
  });
  test('says nothing for a meeting held once', () => {
    expect(repeatLine(0, null)).toBeNull();
    expect(repeatLine(0, 1)).toBeNull();
  });
});

describe('the card’s Join', () => {
  const at = '2026-12-21T15:00:00.000Z';
  const meeting = (joinUrl: string | null) => ({ startsAt: at, durationMinutes: 30, joinUrl });

  test('a meeting with a link: Join, before it starts and while it runs', () => {
    const link = 'https://meet.example/review';
    expect(joinLinkOf(meeting(link), new Date('2026-12-20T09:00:00Z'))).toBe(link);
    expect(joinLinkOf(meeting(link), new Date('2026-12-21T15:20:00Z'))).toBe(link);
  });

  test('no Join without a link, or once it is over', () => {
    expect(joinLinkOf(meeting(null), new Date('2026-12-21T15:10:00Z'))).toBeNull();
    expect(
      joinLinkOf(meeting('https://meet.example/x'), new Date('2026-12-21T15:30:00Z')),
    ).toBeNull();
  });
});
