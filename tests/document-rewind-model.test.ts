import { describe, expect, test } from 'bun:test';
import {
  versionAt,
  versionDays,
  versionSpan,
  versionStops,
} from '@robis/web/features/documents/document-rewind.ts';
import {
  exactRewindParam,
  parseRewindAt,
  REWIND_PARAM,
  stepFrom,
  withRewindAt,
} from '@robis/web/features/rewind/rewind-model.ts';

/**
 * Rewind on a document (R6), the parts with no screen: which kept version
 * a moment shows, the days and stops of the timeline, and a moment named
 * to the millisecond so two versions kept a moment apart are both reached.
 */

const at = (iso: string) => Date.parse(iso);
const versions = [
  { id: 'c', createdAt: '2026-12-15T16:30:00.000Z' },
  { id: 'b', createdAt: '2026-12-15T09:10:00.500Z' },
  { id: 'b2', createdAt: '2026-12-15T09:10:00.501Z' },
  { id: 'a', createdAt: '2026-12-12T11:00:00.000Z' },
];

describe('the version a moment shows', () => {
  test('is the latest kept at or before it, whatever order they come in', () => {
    expect(versionAt(versions, at('2026-12-15T16:30:00.000Z'))?.id).toBe('c');
    expect(versionAt(versions, at('2026-12-15T12:00:00Z'))?.id).toBe('b2');
    expect(versionAt(versions, at('2026-12-15T09:10:00.500Z'))?.id).toBe('b');
    expect(versionAt(versions, at('2026-12-13T00:00:00Z'))?.id).toBe('a');
  });

  test('is none before the first was kept, or with none kept', () => {
    expect(versionAt(versions, at('2026-12-01T00:00:00Z'))).toBeNull();
    expect(versionAt([], at('2026-12-15T00:00:00Z'))).toBeNull();
  });
});

describe('the timeline', () => {
  test('a tick for each day with versions, oldest first, counted', () => {
    expect(versionDays(versions)).toEqual([
      { day: '2026-12-12', count: 1 },
      { day: '2026-12-15', count: 3 },
    ]);
  });

  test('stops at every version, oldest first, so Previous and Next go version by version', () => {
    expect(versionStops(versions)).toEqual([
      at('2026-12-12T11:00:00.000Z'),
      at('2026-12-15T09:10:00.500Z'),
      at('2026-12-15T09:10:00.501Z'),
      at('2026-12-15T16:30:00.000Z'),
    ]);
  });

  test('two versions a millisecond apart are both stepped to when steps are exact', () => {
    const stops = versionStops(versions);
    const b = at('2026-12-15T09:10:00.500Z');
    expect(stepFrom(stops, b, 1, 0)).toBe(at('2026-12-15T09:10:00.501Z'));
    expect(stepFrom(stops, at('2026-12-15T09:10:00.501Z'), -1, 0)).toBe(b);
    // The board's steps keep their second of slack.
    expect(stepFrom(stops, b, 1)).toBe(at('2026-12-15T16:30:00.000Z'));
  });

  test('spans the first version to now, and at least an hour', () => {
    const now = at('2026-12-16T10:00:00Z');
    expect(versionSpan(versions, now)).toEqual({ from: at('2026-12-12T11:00:00.000Z'), to: now });
    const fresh = [{ id: 'x', createdAt: '2026-12-16T09:59:00Z' }];
    expect(versionSpan(fresh, now)).toEqual({ from: now - 3_600_000, to: now });
    expect(versionSpan([], now)).toEqual({ from: now - 3_600_000, to: now });
  });
});

describe('a moment to the millisecond', () => {
  test('keeps the milliseconds when it has some, and reads back the same', () => {
    const moment = new Date('2026-12-15T09:10:00.501Z');
    expect(exactRewindParam(moment)).toBe('2026-12-15T09:10:00.501Z');
    expect(parseRewindAt(exactRewindParam(moment))?.getTime()).toBe(moment.getTime());
  });

  test('a document’s address keeps the milliseconds; the board’s still writes the second', () => {
    const moment = new Date('2026-12-15T09:10:00.501Z');
    const exact = new URLSearchParams(withRewindAt('seed=x', moment, true));
    expect(exact.get(REWIND_PARAM)).toBe('2026-12-15T09:10:00.501Z');
    expect(exact.get('seed')).toBe('x');
    expect(new URLSearchParams(withRewindAt('', moment)).get(REWIND_PARAM)).toBe(
      '2026-12-15T09:10:00Z',
    );
  });

  test('is written to the second when it falls on one, as the board writes it', () => {
    expect(exactRewindParam(new Date('2026-12-15T16:12:00Z'))).toBe('2026-12-15T16:12:00Z');
  });
});
