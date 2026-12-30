import { describe, expect, test } from 'bun:test';
import {
  shiftIcs,
  shiftIcsName,
  shiftIcsReady,
} from '@robis/web/features/signup-sheets/shift-ics.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * A shift you hold saved as a calendar file, without a database: only a
 * place counts (not a place in line), times are floating as the feed
 * writes them, a shift without times is all of its day, and the event's
 * id is the shift's so saving it again updates it.
 */

const sheet = { title: 'Food bank, Saturday', heldOn: '2027-01-09', place: 'St Mary’s hall' };
const shift = {
  id: '6f1c2f9e-6c1b-4b7e-9d43-2a3c1d5e7f80',
  label: 'Morning',
  startsAt: '09:00',
  endsAt: '12:30',
  mine: { status: 'taken' as const },
};
const now = new Date('2027-01-02T10:00:00Z');
const link = 'https://robis.me/workspaces/w1/seats/signups';

describe('a shift as a calendar file', () => {
  test('only a place on the shift may be saved, not a place in line or none', () => {
    expect(shiftIcsReady(shift)).toBe(true);
    expect(shiftIcsReady({ ...shift, mine: { status: 'waiting' } })).toBe(false);
    expect(shiftIcsReady({ ...shift, mine: null })).toBe(false);
  });

  test('writes floating times, the title, place and link, with the shift’s id', () => {
    const file = shiftIcs(sheet, shift, { link, now, locale: 'en' });
    expect(file.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(file).toContain('DTSTART:20270109T090000\r\n');
    expect(file).toContain('DTEND:20270109T123000\r\n');
    expect(file).toContain('SUMMARY:Morning: Food bank\\, Saturday\r\n');
    expect(file).toContain(
      'DESCRIPTION:Your place on this shift\\, at St Mary’s hall\\, on Robis.',
    );
    expect(file).toContain(`UID:signup-shift-${shift.id}@robis`);
    expect(file).toContain(`URL:${link}`);
    expect(file).toContain('STATUS:CONFIRMED');
  });

  test('a shift without times is all of its day, in the reader’s language', () => {
    const file = shiftIcs(
      { ...sheet, place: null },
      { ...shift, startsAt: null, endsAt: null },
      { link: null, now, locale: 'es' },
    );
    expect(file).toContain('DTSTART;VALUE=DATE:20270109\r\n');
    expect(file).toContain('DTEND;VALUE=DATE:20270110\r\n');
    expect(file).toContain('DESCRIPTION:Tu plaza en este turno\\, en Robis.');
    expect(file).not.toContain('URL:');
  });

  test('names the file by the sheet and its day', () => {
    expect(shiftIcsName('Food bank, Saturday', '2027-01-09')).toBe(
      'shift-food-bank-saturday-2027-01-09.ics',
    );
    expect(shiftIcsName('!!!', '2027-01-09')).toBe('shift-sheet-2027-01-09.ics');
  });

  test('the button’s name begins with its words in both languages', () => {
    for (const messages of [en, es]) {
      expect(messages['signups.ics.saveFor']).toStartWith(messages['signups.ics.save']);
    }
  });
});
