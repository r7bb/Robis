import { describe, expect, test } from 'bun:test';
import { feedYears, orgDateEvent } from '@robis/api/calendar-org-dates';
import { calendarFile } from '@robis/api/ics';

/**
 * Organization dates in a calendar feed (O7), without a database: which
 * years the feed carries, and one date's day as an all-day event with an
 * id that stays the same for the date and the year.
 */

const DATE = {
  id: '0b7c9a52-5a0e-4a8e-9d3f-2f1c7e6b4a10',
  name: 'Budget deadline',
  on: '2027-03-15',
  workspaceId: '6f1d2c3b-4a5e-4f60-8b7a-9c0d1e2f3a4b',
  workspaceName: 'Student Government',
  seatName: 'Treasurer' as string | null,
  updatedAt: new Date('2026-12-01T10:00:00Z'),
};

describe('feedYears', () => {
  test('runs from the first of this year to the last of next year', () => {
    expect(feedYears('2026-12-29')).toEqual({ firstDay: '2026-01-01', lastDay: '2027-12-31' });
  });

  test('on the first day of a year, that year and the next', () => {
    expect(feedYears('2027-01-01')).toEqual({ firstDay: '2027-01-01', lastDay: '2028-12-31' });
  });
});

describe('orgDateEvent', () => {
  test('an all-day event on the day, titled with the date’s name', () => {
    const event = orgDateEvent(DATE, 'https://robis.example');
    expect(event.when).toEqual({ day: '2027-03-15' });
    expect(event.title).toBe('Budget deadline');
    expect(event.canceled).toBe(false);
    expect(event.url).toBe(`https://robis.example/workspaces/${DATE.workspaceId}/seats/dates`);
  });

  test('says which seat it is for, or that it is for everyone', () => {
    expect(orgDateEvent(DATE, '').description).toBe(
      'For the Treasurer seat. In Student Government, on Robis.',
    );
    expect(orgDateEvent({ ...DATE, seatName: null }, '').description).toBe(
      'For everyone. In Student Government, on Robis.',
    );
  });

  test('the id is the date’s and the year’s: the same each time, another the next year', () => {
    const once = orgDateEvent(DATE, '').uid;
    expect(orgDateEvent(DATE, '').uid).toBe(once);
    expect(once).toBe(`org-date-${DATE.id}-2027@robis`);
    // Moved within the year: the same event, updated in place.
    expect(orgDateEvent({ ...DATE, on: '2027-03-20' }, '').uid).toBe(once);
    expect(orgDateEvent({ ...DATE, on: '2028-03-15' }, '').uid).not.toBe(once);
  });

  test('no address without a web origin', () => {
    expect(orgDateEvent(DATE, '').url).toBeNull();
  });

  test('written as a date with no time, its name escaped and long lines folded', () => {
    const name = `Elections; nominations, close ${'and more '.repeat(10)}`;
    const ics = calendarFile('Robis meetings', [orgDateEvent({ ...DATE, name }, '')]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270315\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270316\r\n');
    expect(ics.replace(/\r\n /g, '')).toContain('SUMMARY:Elections\\; nominations\\, close and');
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});
