import { describe, expect, test } from 'bun:test';
import { personTitle } from '@robis/web/lib/person-title.ts';
import {
  awayLine,
  awayNotice,
  awayOn,
  awayOnDueLine,
  backOn,
  pickerName,
} from '@robis/web/lib/time-off.ts';

/** 2027-01-08 is a Friday. */

describe('time away beside a name', () => {
  test('back on the next working day, a weekend inside a break counted as part of it', () => {
    expect(backOn(new Set(['2027-01-06']), '2027-01-06')).toBe('2027-01-07');
    expect(backOn(new Set(['2027-01-08']), '2027-01-08')).toBe('2027-01-11');
    expect(backOn(new Set(['2027-01-08', '2027-01-11']), '2027-01-08')).toBe('2027-01-12');
    expect(backOn(new Set(['2027-01-07', '2027-01-08']), '2027-01-07')).toBe('2027-01-11');
  });

  test('says away today and when back, away tomorrow, or nothing', () => {
    expect(awayLine(['2027-01-08', '2027-01-11'], '2027-01-08')).toBe(
      'Away today, back Tue 12 Jan',
    );
    expect(awayLine(['2027-01-08'], '2027-01-07')).toBe('Away tomorrow');
    expect(awayLine(['2027-01-20'], '2027-01-07')).toBeNull();
    expect(awayLine([], '2027-01-07')).toBeNull();
    expect(awayLine(undefined, '2027-01-07')).toBeNull();
  });

  test('a name hover carries the line, on the viewer’s own day', () => {
    const now = new Date(2027, 0, 8, 10);
    expect(personTitle('Ana', { timeOff: ['2027-01-08'] }, now)).toBe(
      'Ana\nAway today, back Mon 11 Jan',
    );
    expect(personTitle('Ana', { timeOff: [] }, now)).toBeUndefined();
  });

  test('who is away on a day, in the order given', () => {
    const people = [
      { name: 'Ana', timeOff: ['2027-01-08'] },
      { name: 'Ben', timeOff: [] },
      { name: 'Cleo', timeOff: ['2027-01-07', '2027-01-08'] },
    ];
    expect(awayOn(people, '2027-01-08').map((p) => p.name)).toEqual(['Ana', 'Cleo']);
    expect(awayOn(people, '2027-01-09')).toEqual([]);
  });
});

describe('an assignee away on the due day', () => {
  const ana = { name: 'Ana', timeOff: ['2027-01-08', '2027-01-11'] };

  test('is said when the due day is one of their days away', () => {
    expect(awayOnDueLine(ana, '2027-01-08')).toBe('Ana is away on the day it is due.');
  });

  test('says nothing for another day, no due day, nobody assigned or no days away', () => {
    expect(awayOnDueLine(ana, '2027-01-07')).toBeNull();
    expect(awayOnDueLine(ana, null)).toBeNull();
    expect(awayOnDueLine(null, '2027-01-08')).toBeNull();
    expect(awayOnDueLine({ name: 'Ben' }, '2027-01-08')).toBeNull();
  });
});

describe('a name in the assignee picker', () => {
  test('says when the person is away today or tomorrow, and is just the name otherwise', () => {
    const ana = { name: 'Ana', timeOff: ['2027-01-08'] };
    expect(pickerName(ana, '2027-01-08')).toBe('Ana (away today, back Mon 11 Jan)');
    expect(pickerName(ana, '2027-01-07')).toBe('Ana (away tomorrow)');
    expect(pickerName(ana, '2027-01-04')).toBe('Ana');
    expect(pickerName({ name: 'Ben' }, '2027-01-08')).toBe('Ben');
  });
});

describe('who in a conversation is away', () => {
  const today = '2027-01-08';

  test('names one person away, with the day they are back', () => {
    const people = [{ name: 'Ana', timeOff: ['2027-01-08'] }, { name: 'Ben' }];
    expect(awayNotice(people, today)).toBe('Ana is away today, back Mon 11 Jan.');
  });

  test('lists each when more than one is away', () => {
    const people = [
      { name: 'Ana', timeOff: ['2027-01-08'] },
      { name: 'Ben', timeOff: ['2027-01-11'] },
    ];
    expect(awayNotice(people, '2027-01-10')).toBe('Ben is away tomorrow.');
    expect(awayNotice([...people, { name: 'Cy', timeOff: ['2027-01-09'] }], today)).toBe(
      'Away: Ana, away today, back Mon 11 Jan; Cy, away tomorrow.',
    );
  });

  test('says nothing when nobody is away', () => {
    expect(awayNotice([{ name: 'Ben' }], today)).toBeNull();
    expect(awayNotice([], today)).toBeNull();
  });
});
