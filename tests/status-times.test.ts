import { describe, expect, test } from 'bun:test';
import { finishedStatusTimes } from '@robis/api/status-stretches';
import { allStatusTimes } from '@robis/web/lib/status-times.ts';
import { spanInWords } from '@robis/web/lib/time-in-status.ts';

/**
 * Time in each status: the stretches before an issue's last move, counted
 * from the audit trail's moves, and the one it is in now, counted on the
 * reader's clock.
 */

const HOUR = 3_600_000;
const filed = new Date('2026-12-01T09:00:00Z');
const at = (hours: number) => new Date(filed.getTime() + hours * HOUR);

describe('time spent before the last move', () => {
  test('never moved: nothing finished yet', () => {
    expect(finishedStatusTimes(filed, [])).toEqual([]);
  });

  test('each stretch belongs to the status its move left, from filing on', () => {
    const moves = [
      { at: at(2), from: 'TODO', to: 'IN_PROGRESS' },
      { at: at(5), from: 'IN_PROGRESS', to: 'IN_REVIEW' },
    ];
    expect(finishedStatusTimes(filed, moves)).toEqual([
      { status: 'TODO', ms: 2 * HOUR },
      { status: 'IN_PROGRESS', ms: 3 * HOUR },
    ]);
  });

  test('a status visited twice adds up, in board order', () => {
    const moves = [
      { at: at(1), from: 'TODO', to: 'IN_REVIEW' },
      { at: at(4), from: 'IN_REVIEW', to: 'IN_PROGRESS' },
      { at: at(6), from: 'IN_PROGRESS', to: 'IN_REVIEW' },
      { at: at(7), from: 'IN_REVIEW', to: 'DONE' },
    ];
    expect(finishedStatusTimes(filed, moves)).toEqual([
      { status: 'TODO', ms: HOUR },
      { status: 'IN_PROGRESS', ms: 2 * HOUR },
      { status: 'IN_REVIEW', ms: 4 * HOUR },
    ]);
  });

  test('an unreadable move or a clock running back costs that stretch only', () => {
    const moves = [
      { at: at(2), from: null, to: null },
      { at: at(1), from: 'IN_PROGRESS', to: 'IN_REVIEW' },
      { at: at(3), from: 'SOMEWHERE', to: 'DONE' },
      { at: at(5), from: 'DONE', to: 'TODO' },
    ];
    expect(finishedStatusTimes(filed, moves)).toEqual([{ status: 'DONE', ms: 2 * HOUR }]);
  });

  test('oldest moves unread: the first stretch is not guessed', () => {
    const moves = [
      { at: at(2), from: 'TODO', to: 'IN_PROGRESS' },
      { at: at(5), from: 'IN_PROGRESS', to: 'IN_REVIEW' },
    ];
    expect(finishedStatusTimes(filed, moves, false)).toEqual([
      { status: 'IN_PROGRESS', ms: 3 * HOUR },
    ]);
  });
});

describe('time in each status, all told', () => {
  const now = at(10);

  test('the stretch it is in now joins its earlier time, longest first', () => {
    const earlier = [
      { status: 'TODO' as const, ms: HOUR },
      { status: 'IN_REVIEW' as const, ms: 2 * HOUR },
    ];
    expect(allStatusTimes(earlier, { status: 'TODO', since: at(6) }, now)).toEqual([
      { status: 'TODO', ms: 5 * HOUR },
      { status: 'IN_REVIEW', ms: 2 * HOUR },
    ]);
  });

  test('a status new to it is added', () => {
    const earlier = [{ status: 'TODO' as const, ms: 3 * HOUR }];
    expect(allStatusTimes(earlier, { status: 'IN_PROGRESS', since: at(9) }, now)).toEqual([
      { status: 'TODO', ms: 3 * HOUR },
      { status: 'IN_PROGRESS', ms: HOUR },
    ]);
  });

  test('a clock behind the move, or no readable date, counts nothing now', () => {
    const earlier = [{ status: 'TODO' as const, ms: HOUR }];
    expect(allStatusTimes(earlier, { status: 'DONE', since: at(12) }, now)).toEqual([
      { status: 'TODO', ms: HOUR },
      { status: 'DONE', ms: 0 },
    ]);
    expect(allStatusTimes(earlier, { status: 'TODO', since: 'not a date' }, now)).toEqual([
      { status: 'TODO', ms: HOUR },
    ]);
  });

  test('spans read in the same words as time in status', () => {
    expect(spanInWords(-5)).toBe('less than an hour');
    expect(spanInWords(3 * HOUR)).toBe('3 hours');
    expect(spanInWords(3 * 24 * HOUR)).toBe('3 days');
  });
});
