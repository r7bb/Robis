import { describe, expect, test } from 'bun:test';
import {
  BLOCK_MINUTES_MAX,
  blockProblem,
  blocksOverlap,
  firstClash,
  onStep,
  snapMinutes,
  snapToStep,
  spanMinutes,
  weekStartUtc,
} from '@robis/shared';
import {
  clockOf,
  dayMark,
  dropSpan,
  fitInWindow,
  minuteOfDay,
  movedSpan,
  nudged,
  pickedSpan,
  placeInWindow,
  quarterAt,
  readPlanHours,
  readTimer,
  resizedSpan,
  startChoices,
  timerMinutes,
  windowSpan,
} from '@robis/web/features/time-blocks/plan-model.ts';

/**
 * Plan my week's arithmetic: quarter hours, overlaps, the weekly count, and
 * where drops, moves, resizes and the keyboard put a block, in a zone with
 * a clock change.
 */

const MIN = 60_000;
const at = (iso: string) => Date.parse(iso);
const LONDON = 'Europe/London';
const day = (year: number, month: number, date: number) => ({
  year,
  month,
  day: date,
  hour: 0,
  minute: 0,
});
const HOURS = { start: 8, end: 19 };

describe('blocks on quarter hours', () => {
  test('an instant is on a quarter hour, or snaps to the nearest', () => {
    expect(onStep(at('2026-12-28T09:15:00Z'))).toBe(true);
    expect(onStep(at('2026-12-28T09:10:00Z'))).toBe(false);
    expect(onStep(at('2026-12-28T09:15:00.500Z'))).toBe(false);
    expect(snapToStep(at('2026-12-28T09:07:00Z'))).toBe(at('2026-12-28T09:00:00Z'));
    expect(snapToStep(at('2026-12-28T09:08:00Z'))).toBe(at('2026-12-28T09:15:00Z'));
  });

  test('a length snaps to quarter hours, a quarter hour to twelve hours', () => {
    expect(snapMinutes(22)).toBe(15);
    expect(snapMinutes(23)).toBe(30);
    expect(snapMinutes(0)).toBe(15);
    expect(snapMinutes(-40)).toBe(15);
    expect(snapMinutes(13 * 60)).toBe(BLOCK_MINUTES_MAX);
  });

  test('what is wrong with a span: order, quarter hours, length', () => {
    const nine = at('2026-12-28T09:00:00Z');
    expect(blockProblem({ start: nine, end: nine + 60 * MIN })).toBeNull();
    expect(blockProblem({ start: nine, end: nine })).toBe('order');
    expect(blockProblem({ start: nine, end: nine - 15 * MIN })).toBe('order');
    expect(blockProblem({ start: nine + 5 * MIN, end: nine + 60 * MIN })).toBe('step');
    expect(blockProblem({ start: nine, end: nine + 12 * 60 * MIN })).toBeNull();
    expect(blockProblem({ start: nine, end: nine + (12 * 60 + 15) * MIN })).toBe('too_long');
    expect(blockProblem({ start: Number.NaN, end: nine })).toBe('order');
    expect(spanMinutes({ start: nine, end: nine + 90 * MIN })).toBe(90);
  });
});

describe('overlaps', () => {
  const a = { id: 'a', start: 0, end: 60 * MIN };
  const b = { id: 'b', start: 90 * MIN, end: 120 * MIN };

  test('touching ends do not overlap; sharing any time does', () => {
    expect(blocksOverlap(a, { start: 60 * MIN, end: 90 * MIN })).toBe(false);
    expect(blocksOverlap(a, { start: 45 * MIN, end: 90 * MIN })).toBe(true);
    expect(blocksOverlap(a, { start: -15 * MIN, end: 120 * MIN })).toBe(true);
    expect(blocksOverlap(a, { start: 15 * MIN, end: 30 * MIN })).toBe(true);
  });

  test('the first block in the way, leaving out the one being moved', () => {
    const blocks = [a, b];
    expect(firstClash(blocks, { start: 60 * MIN, end: 90 * MIN })).toBeNull();
    expect(firstClash(blocks, { start: 30 * MIN, end: 100 * MIN })?.id).toBe('a');
    expect(firstClash(blocks, { start: 30 * MIN, end: 75 * MIN }, 'a')).toBeNull();
    expect(firstClash(blocks, { start: 100 * MIN, end: 150 * MIN }, 'a')?.id).toBe('b');
  });
});

describe('the weekly count', () => {
  test('counts from Monday midnight UTC', () => {
    const monday = at('2026-12-28T00:00:00Z');
    expect(weekStartUtc(at('2026-12-28T00:00:00Z'))).toBe(monday);
    expect(weekStartUtc(at('2026-12-31T13:45:00Z'))).toBe(monday);
    expect(weekStartUtc(at('2027-01-03T23:45:00Z'))).toBe(monday);
    expect(weekStartUtc(at('2027-01-04T00:00:00Z'))).toBe(at('2027-01-04T00:00:00Z'));
  });
});

describe('the hours a day shows', () => {
  test('08:00 to 19:00 on the clock, across a clock change', () => {
    // Clocks go forward in London on 29 March 2026: 08:00 is then 07:00 UTC.
    expect(windowSpan(day(2026, 3, 28), HOURS, LONDON)).toEqual({
      start: at('2026-03-28T08:00:00Z'),
      end: at('2026-03-28T19:00:00Z'),
    });
    expect(windowSpan(day(2026, 3, 30), HOURS, LONDON)).toEqual({
      start: at('2026-03-30T07:00:00Z'),
      end: at('2026-03-30T18:00:00Z'),
    });
    expect(windowSpan(day(2026, 12, 28), { start: 20, end: 24 }, LONDON)).toEqual({
      start: at('2026-12-28T20:00:00Z'),
      end: at('2026-12-29T00:00:00Z'),
    });
  });

  test('where a block sits in the window, cut at its edges', () => {
    const win = { start: 0, end: 600 * MIN };
    expect(placeInWindow({ start: 60 * MIN, end: 120 * MIN }, win)).toEqual({
      top: 0.1,
      height: 0.1,
    });
    expect(placeInWindow({ start: -60 * MIN, end: 60 * MIN }, win)).toEqual({
      top: 0,
      height: 0.1,
    });
    expect(placeInWindow({ start: 600 * MIN, end: 660 * MIN }, win)).toBeNull();
  });
});

describe('dropping, moving and resizing', () => {
  const win = windowSpan(day(2026, 12, 28), HOURS, LONDON);
  const eight = win.start;
  const fraction = (minutes: number) => minutes / (11 * 60);

  test('the quarter hour under the pointer, never past the last one', () => {
    expect(quarterAt(win, fraction(70))).toBe(eight + 60 * MIN);
    expect(quarterAt(win, fraction(75))).toBe(eight + 75 * MIN);
    expect(quarterAt(win, 1)).toBe(win.end - 15 * MIN);
    expect(quarterAt(win, -0.5)).toBe(eight);
  });

  test('an issue dropped makes an hour, kept inside the hours shown', () => {
    expect(dropSpan(win, fraction(70))).toEqual({
      start: eight + 60 * MIN,
      end: eight + 120 * MIN,
    });
    expect(dropSpan(win, 0.99)).toEqual({ start: win.end - 60 * MIN, end: win.end });
  });

  test('a span is moved up to fit, and no longer than the window', () => {
    expect(fitInWindow(win.end - 30 * MIN, 90, win)).toEqual({
      start: win.end - 90 * MIN,
      end: win.end,
    });
    expect(fitInWindow(eight, 24 * 60, win)).toEqual(win);
  });

  test('a moved block keeps where it was held and its length, on a quarter hour', () => {
    // Held 20 minutes in, let go 2h 07m into the day: it starts at 09:45.
    expect(movedSpan(win, fraction(127), 60, 20 * MIN)).toEqual({
      start: eight + 105 * MIN,
      end: eight + 165 * MIN,
    });
    expect(movedSpan(win, fraction(5), 60, 30 * MIN)).toEqual({
      start: eight,
      end: eight + 60 * MIN,
    });
  });

  test('a resized block ends on the nearest quarter hour, a quarter hour long at least', () => {
    const block = { start: eight + 60 * MIN, end: eight + 120 * MIN };
    expect(resizedSpan(block, win, fraction(158))).toEqual({
      start: block.start,
      end: eight + 165 * MIN,
    });
    expect(resizedSpan(block, win, fraction(10))).toEqual({
      start: block.start,
      end: block.start + 15 * MIN,
    });
    expect(resizedSpan(block, win, 1.5)).toEqual({ start: block.start, end: win.end });
  });

  test('a resize stops at twelve hours, even with the whole day shown', () => {
    const whole = windowSpan(day(2026, 12, 28), { start: 0, end: 24 }, LONDON);
    const block = { start: whole.start + 60 * MIN, end: whole.start + 120 * MIN };
    expect(resizedSpan(block, whole, 1).end).toBe(block.start + BLOCK_MINUTES_MAX * MIN);
  });
});

describe('the keyboard', () => {
  const win = { start: 0, end: 600 * MIN };
  const block = { start: 60 * MIN, end: 120 * MIN };

  test('arrows move a quarter hour; with Shift they change the length', () => {
    expect(nudged(block, 'earlier', win)).toEqual({ start: 45 * MIN, end: 105 * MIN });
    expect(nudged(block, 'later', win)).toEqual({ start: 75 * MIN, end: 135 * MIN });
    expect(nudged(block, 'shorter', win)).toEqual({ start: 60 * MIN, end: 105 * MIN });
    expect(nudged(block, 'longer', win)).toEqual({ start: 60 * MIN, end: 135 * MIN });
  });

  test('nothing past the hours shown, under a quarter hour or over twelve hours', () => {
    expect(nudged({ start: 0, end: 60 * MIN }, 'earlier', win)).toBeNull();
    expect(nudged({ start: 540 * MIN, end: 600 * MIN }, 'later', win)).toBeNull();
    expect(nudged({ start: 540 * MIN, end: 600 * MIN }, 'longer', win)).toBeNull();
    expect(nudged({ start: 60 * MIN, end: 75 * MIN }, 'shorter', win)).toBeNull();
    const wide = { start: 0, end: 24 * 60 * MIN };
    expect(nudged({ start: 0, end: 12 * 60 * MIN }, 'longer', wide)).toBeNull();
  });
});

describe('the picker', () => {
  test('start times are each quarter hour shown, the last hour’s included', () => {
    const choices = startChoices({ start: 8, end: 10 });
    expect(choices).toEqual([480, 495, 510, 525, 540, 555, 570, 585]);
    expect(clockOf(choices[1]!)).toBe('08:15');
    expect(clockOf(0)).toBe('00:00');
  });

  test('a pick is a span on the clock of the zone, across a clock change', () => {
    expect(pickedSpan(day(2026, 3, 30), 9 * 60 + 30, 90, LONDON)).toEqual({
      start: at('2026-03-30T08:30:00Z'),
      end: at('2026-03-30T10:00:00Z'),
    });
    expect(minuteOfDay(at('2026-03-30T08:30:00Z'), LONDON)).toBe(9 * 60 + 30);
  });
});

describe('greyed days', () => {
  test('a day off for the workspace comes before your own time away', () => {
    expect(dayMark('2026-12-25', ['2026-12-25'], ['2026-12-25'])).toBe('dayOff');
    expect(dayMark('2026-12-29', ['2026-12-25'], ['2026-12-29'])).toBe('away');
    expect(dayMark('2026-12-30', ['2026-12-25'], ['2026-12-29'])).toBeNull();
  });
});

describe('kept on this device', () => {
  test('the hours shown: what was kept when it makes sense, the default otherwise', () => {
    expect(readPlanHours(null)).toEqual({ start: 8, end: 19 });
    expect(readPlanHours('{"start":6,"end":22}')).toEqual({ start: 6, end: 22 });
    expect(readPlanHours('{"start":0,"end":24}')).toEqual({ start: 0, end: 24 });
    for (const bad of ['{"start":9,"end":9}', '{"start":-1,"end":5}', '{"start":8.5,"end":19}']) {
      expect(readPlanHours(bad)).toEqual({ start: 8, end: 19 });
    }
    expect(readPlanHours('not json')).toEqual({ start: 8, end: 19 });
  });

  test('a running timer, or nothing for anything unreadable', () => {
    const timer = { issueId: 'i', issueKey: 'WEB-1', startedAt: 1000 };
    expect(readTimer(JSON.stringify(timer))).toEqual(timer);
    expect(readTimer('{"issueId":"i"}')).toBeNull();
    expect(readTimer('[]')).toBeNull();
    expect(readTimer('nope')).toBeNull();
  });

  test('a stopped timer logs whole minutes, one at least and a day at most', () => {
    expect(timerMinutes(0, 20 * 1000)).toBe(1);
    expect(timerMinutes(0, 45 * MIN + 29_000)).toBe(45);
    expect(timerMinutes(0, 45 * MIN + 31_000)).toBe(46);
    expect(timerMinutes(0, 30 * 60 * MIN)).toBe(24 * 60);
  });
});
