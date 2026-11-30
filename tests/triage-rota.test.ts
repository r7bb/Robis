import { describe, expect, test } from 'bun:test';
import { onTriageDuty, weekStartOf } from '@robis/shared';

/** A board's triage rota: a week each, in order, passing over anyone who cannot watch. */

describe('the week', () => {
  test('starts on Monday, by UTC', () => {
    expect(weekStartOf('2026-11-30')).toBe('2026-11-30');
    expect(weekStartOf('2026-12-06')).toBe('2026-11-30');
    expect(weekStartOf('2026-12-07')).toBe('2026-12-07');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28');
  });
});

describe('whose week it is', () => {
  const rota = ['ada', 'ben', 'cal'];

  test('the first person from the week it began, then each in turn, round again', () => {
    expect(onTriageDuty(rota, '2026-11-30', '2026-12-02')).toBe('ada');
    expect(onTriageDuty(rota, '2026-11-30', '2026-12-07')).toBe('ben');
    expect(onTriageDuty(rota, '2026-11-30', '2026-12-14')).toBe('cal');
    expect(onTriageDuty(rota, '2026-11-30', '2026-12-21')).toBe('ada');
  });

  test('a turn for someone who cannot watch passes to the next who can', () => {
    const left = new Set(['ben']);
    const canWatch = (id: string) => !left.has(id);
    expect(onTriageDuty(rota, '2026-11-30', '2026-12-07', canWatch)).toBe('cal');
    expect(onTriageDuty(['ben'], '2026-11-30', '2026-12-07', canWatch)).toBeNull();
  });

  test('no rota is nobody’s week; a day before it began is its first week', () => {
    expect(onTriageDuty([], '2026-11-30', '2026-12-07')).toBeNull();
    expect(onTriageDuty(rota, '2026-12-07', '2026-11-30')).toBe('ada');
  });
});
