import { describe, expect, test } from 'bun:test';
import {
  meetingIcs,
  meetingIcsName,
  meetingIcsReady,
} from '@robis/web/features/meetings/meeting-ics.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * A meeting saved as a calendar file, without a database: each occurrence
 * still to come at its own instant with the feed's ids, a weekly repeat
 * keeping its wall-clock time across a clock change, and nothing to save
 * once it is called off or over.
 */

const meeting = {
  id: '0b8e2f4a-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
  title: 'Weekly sync',
  agenda: 'Budget, then sign-ups',
  joinUrl: 'https://meet.example.org/abc',
  // 18:00 in London, a fortnight before the clocks go forward on 28 March 2027.
  startsAt: '2027-03-14T18:00:00.000Z',
  durationMinutes: 45,
  timeZone: 'Europe/London',
  repeatCount: 4,
  canceledAt: null,
};
const link = 'https://robis.me/workspaces/w1/meetings#meeting-x';

function lines(file: string, name: string): string[] {
  return file.split('\r\n').filter((line) => line.startsWith(name));
}

describe('a meeting as a calendar file', () => {
  test('gives each occurrence still to come, with the feed’s ids, at the same London time', () => {
    const now = new Date('2027-03-20T12:00:00Z');
    const file = meetingIcs(meeting, { link, now, locale: 'en' });
    expect(lines(file, 'UID:')).toEqual([
      `UID:${meeting.id}-1@robis`,
      `UID:${meeting.id}-2@robis`,
      `UID:${meeting.id}-3@robis`,
    ]);
    // 18:00 GMT, then 18:00 BST (17:00 UTC) once the clocks change.
    expect(lines(file, 'DTSTART:')).toEqual([
      'DTSTART:20270321T180000Z',
      'DTSTART:20270328T170000Z',
      'DTSTART:20270404T170000Z',
    ]);
    expect(lines(file, 'DTEND:')[0]).toBe('DTEND:20270321T184500Z');
  });

  test('an occurrence under way still counts', () => {
    const now = new Date('2027-03-14T18:30:00Z');
    expect(lines(meetingIcs(meeting, { link, now, locale: 'en' }), 'UID:')).toHaveLength(4);
  });

  test('writes the agenda, join link and link back, in the reader’s language', () => {
    const now = new Date('2027-03-01T00:00:00Z');
    const english = meetingIcs(meeting, { link, now, locale: 'en' });
    expect(english).toContain('SUMMARY:Weekly sync\r\n');
    expect(english).toContain(
      'DESCRIPTION:Budget\\, then sign-ups\\n\\nJoin: https://meet.example.org/abc',
    );
    expect(english).toContain(`URL:${link}`);
    const spanish = meetingIcs(
      { ...meeting, agenda: null, joinUrl: null },
      {
        link: null,
        now,
        locale: 'es',
      },
    );
    expect(spanish).toContain('DESCRIPTION:En Robis.\r\n');
    expect(spanish).not.toContain('URL:');
  });

  test('nothing to save once called off or over', () => {
    const before = new Date('2027-03-01T00:00:00Z');
    expect(meetingIcsReady(meeting, before)).toBe(true);
    expect(meetingIcsReady({ ...meeting, canceledAt: '2027-03-02T00:00:00.000Z' }, before)).toBe(
      false,
    );
    expect(meetingIcsReady(meeting, new Date('2027-04-04T18:00:00Z'))).toBe(false);
    const oneOff = { ...meeting, repeatCount: null };
    expect(meetingIcsReady(oneOff, new Date('2027-03-14T18:44:00Z'))).toBe(true);
    expect(meetingIcsReady(oneOff, new Date('2027-03-14T18:45:00Z'))).toBe(false);
  });

  test('names the file by the meeting, and the button begins with its words', () => {
    expect(meetingIcsName('Weekly sync')).toBe('meeting-weekly-sync.ics');
    expect(meetingIcsName('***')).toBe('meeting-robis.ics');
    for (const messages of [en, es]) {
      expect(messages['meeting.ics.saveFor']).toStartWith(messages['meeting.ics.save']);
    }
  });
});
