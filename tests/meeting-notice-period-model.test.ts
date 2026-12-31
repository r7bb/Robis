import { describe, expect, test } from 'bun:test';
import {
  contracts,
  draftMinutes,
  MEETING_NOTICE_DAYS_MAX,
  type MinutesRecord,
  noticeDaysInEffect,
  noticeShort,
} from '@robis/shared';
import { parseNoticeDays } from '@robis/web/features/organization/notice-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * A meeting's notice period, without a database: when notice is short,
 * when the setting is in effect, the drafted minutes' line in English and
 * Spanish, the contract's bounds, the trail's words and the copy.
 */

const DAY = 86_400_000;
const MINUTE = 60_000;
const GIVEN = new Date('2027-01-01T09:00:00.000Z');
const after = (ms: number) => new Date(GIVEN.getTime() + ms);

describe('short notice', () => {
  test('counts days on the meeting’s wall clock, across a change of the clocks', () => {
    const zone = 'America/New_York';
    // Sunday 7 March, 10:00 EST, to Sunday 14 March, 10:00 EDT: 167 hours, a week on the clock.
    const spring = { noticeGivenAt: '2027-03-07T15:00:00Z', noticeDays: 7, timeZone: zone };
    expect(noticeShort({ ...spring, startsAt: '2027-03-14T14:00:00Z' })).toBe(null);
    expect(noticeShort({ ...spring, startsAt: '2027-03-14T13:59:00Z' })).toEqual({
      givenDays: 6,
      askedDays: 7,
    });
    // Sunday 31 October, 10:00 EDT, to Sunday 7 November, 09:59 EST: over 168 hours, not a week.
    const autumn = { noticeGivenAt: '2027-10-31T14:00:00Z', noticeDays: 7, timeZone: zone };
    expect(noticeShort({ ...autumn, startsAt: '2027-11-07T14:59:00Z' })).toEqual({
      givenDays: 6,
      askedDays: 7,
    });
  });

  test('exactly the days asked is enough', () => {
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(7 * DAY),
        noticeDays: 7,
      }),
    ).toBe(null);
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(30 * DAY),
        noticeDays: 7,
      }),
    ).toBe(null);
  });

  test('a minute less is short, counted in whole days given', () => {
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(7 * DAY - MINUTE),
        noticeDays: 7,
      }),
    ).toEqual({ givenDays: 6, askedDays: 7 });
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(3 * DAY + 5 * MINUTE),
        noticeDays: 7,
      }),
    ).toEqual({ givenDays: 3, askedDays: 7 });
  });

  test('a meeting called for today, or for a time already gone, gave no days', () => {
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(2 * MINUTE),
        noticeDays: 1,
      }),
    ).toEqual({ givenDays: 0, askedDays: 1 });
    expect(
      noticeShort({ timeZone: 'UTC', noticeGivenAt: GIVEN, startsAt: after(-DAY), noticeDays: 1 }),
    ).toEqual({
      givenDays: 0,
      askedDays: 1,
    });
  });

  test('is never short with the setting off, and reads ISO strings too', () => {
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN,
        startsAt: after(MINUTE),
        noticeDays: null,
      }),
    ).toBe(null);
    expect(
      noticeShort({
        timeZone: 'UTC',
        noticeGivenAt: GIVEN.toISOString(),
        startsAt: after(2 * DAY).toISOString(),
        noticeDays: 7,
      }),
    ).toEqual({ givenDays: 2, askedDays: 7 });
    expect(
      noticeShort({ timeZone: 'UTC', noticeGivenAt: GIVEN, startsAt: 'not a time', noticeDays: 7 }),
    ).toBe(null);
  });

  test('the setting is in effect only in organization mode', () => {
    expect(noticeDaysInEffect({ organizationMode: true, meetingNoticeDays: 7 })).toBe(7);
    expect(noticeDaysInEffect({ organizationMode: false, meetingNoticeDays: 7 })).toBe(null);
    expect(noticeDaysInEffect({ organizationMode: true, meetingNoticeDays: null })).toBe(null);
  });
});

describe('the setting in the contract', () => {
  const body = contracts['organization.meetingNotice'].body!;

  test('takes a whole number of days from 1 to 60, or null for off', () => {
    for (const days of [1, 7, MEETING_NOTICE_DAYS_MAX, null]) {
      expect(body.safeParse({ days }).success).toBe(true);
    }
    for (const days of [0, 61, 2.5, -1, '7']) {
      expect(body.safeParse({ days }).success).toBe(false);
    }
    expect(body.safeParse({}).success).toBe(false);
  });
});

const record = (over: Partial<MinutesRecord> = {}): MinutesRecord => ({
  title: 'Board, 14 January',
  startsAt: '2027-01-14T18:00:00.000Z',
  timeZone: 'Europe/London',
  agenda: null,
  agendaItems: [],
  notes: '',
  present: ['Ana Ruiz', 'Cy Park'],
  apologies: [],
  absent: [],
  quorum: { votingSeats: 2, present: 2, needed: 2, met: true },
  motions: [],
  decisions: [],
  resolutions: [],
  ...over,
});

const part = (text: string, heading: string, next: string) =>
  text.slice(
    text.indexOf(`## ${heading}\n\n`) + heading.length + 5,
    text.indexOf(`\n\n## ${next}`),
  );

describe('drafted minutes', () => {
  test('say a meeting was called at short notice, after the quorum, in English', () => {
    const text = draftMinutes(record({ shortNotice: { givenDays: 3, askedDays: 7 } }), 'en');
    expect(part(text, 'Attendance', 'Agenda')).toBe(
      'Present: Ana Ruiz, Cy Park.\n\nQuorum: 2 of 2 voting seats present, 2 needed. Quorum was met.\n\nCalled at short notice: 3 days given, 7 asked.',
    );
    expect(draftMinutes(record({ shortNotice: { givenDays: 1, askedDays: 2 } }), 'en')).toContain(
      'Called at short notice: 1 day given, 2 asked.',
    );
  });

  test('and in Spanish', () => {
    const text = draftMinutes(record({ shortNotice: { givenDays: 3, askedDays: 7 } }), 'es');
    expect(part(text, 'Asistencia', 'Orden del día')).toEndWith(
      'Convocada con poca antelación: 3 días de aviso, se pedían 7.',
    );
    expect(draftMinutes(record({ shortNotice: { givenDays: 1, askedDays: 2 } }), 'es')).toContain(
      'Convocada con poca antelación: 1 día de aviso, se pedían 2.',
    );
  });

  test('say nothing of notice when it was enough or not asked', () => {
    const plain = draftMinutes(record(), 'en');
    expect(draftMinutes(record({ shortNotice: null }), 'en')).toBe(plain);
    expect(plain).not.toContain('short notice');
    expect(draftMinutes(record({ shortNotice: null }), 'es')).not.toContain('antelación');
  });
});

describe('the trail', () => {
  test('says what notice was set, cleared or changed', () => {
    expect(describeEvent('workspace.meeting_notice_set', { days: 7 })).toBe(
      'asked for 7 days of notice before meetings',
    );
    expect(describeEvent('workspace.meeting_notice_set', { days: 1 })).toBe(
      'asked for 1 day of notice before meetings',
    );
    expect(describeEvent('workspace.meeting_notice_set', { days: null })).toBe(
      'stopped asking for days of notice before meetings',
    );
    expect(describeEvent('workspace.meeting_notice_set', {})).toBe(
      'changed the days of notice meetings ask for',
    );
  });
});

describe('the copy', () => {
  test('the form’s warning and the card’s mark, in English and Spanish', () => {
    expect(translatePlural('en', 'meeting.shortNotice.warning', 3, { asked: 7 })).toBe(
      'Short notice: 3 days. Your rules ask for 7.',
    );
    expect(translatePlural('en', 'meeting.shortNotice.warning', 1, { asked: 7 })).toBe(
      'Short notice: 1 day. Your rules ask for 7.',
    );
    expect(translatePlural('en', 'meeting.shortNotice.mark', 7, { given: 3 })).toBe(
      'Short notice (3 of 7 days)',
    );
    expect(translatePlural('en', 'meeting.shortNotice.mark', 1, { given: 0 })).toBe(
      'Short notice (0 of 1 day)',
    );
    expect(translatePlural('es', 'meeting.shortNotice.warning', 3, { asked: 7 })).toBe(
      'Aviso con poca antelación: 3 días. Tus normas piden 7.',
    );
    expect(translatePlural('es', 'meeting.shortNotice.mark', 7, { given: 3 })).toBe(
      'Poca antelación (3 de 7 días)',
    );
  });

  test('the setting’s words, with no dashes and curly apostrophes only', () => {
    expect(translate('en', 'organization.notice.field')).toBe('Days of notice for meetings');
    expect(translate('en', 'organization.notice.help')).toBe(
      'What your rules ask. Robis warns when a meeting is called with less; it never stops one.',
    );
    expect(translate('en', 'organization.notice.saved')).toBe('Saved');
    const keys = [
      'organization.notice.field',
      'organization.notice.help',
      'organization.notice.save',
      'organization.notice.saved',
      'organization.notice.invalid',
      'organization.notice.failed',
      'meeting.shortNotice.warning.one',
      'meeting.shortNotice.warning.other',
      'meeting.shortNotice.mark.one',
      'meeting.shortNotice.mark.other',
      'audit.meetingNotice.set.one',
      'audit.meetingNotice.set.other',
      'audit.meetingNotice.cleared',
      'audit.meetingNotice.changed',
    ] as const;
    for (const locale of ['en', 'es'] as const) {
      for (const key of keys) {
        const words = translate(locale, key);
        expect(words).not.toMatch(/[\u2013\u2014']/);
        expect(words).not.toMatch(/compliant|guarantee/i);
      }
    }
  });
});

describe('the days as typed in the settings', () => {
  test('empty is none, 1 to 60 whole days are kept, anything else is refused', () => {
    expect(parseNoticeDays('')).toBe(null);
    expect(parseNoticeDays('  ')).toBe(null);
    expect(parseNoticeDays('7')).toBe(7);
    expect(parseNoticeDays(' 60 ')).toBe(60);
    for (const typed of ['0', '61', '2.5', '-3', 'seven', '1e1']) {
      expect(parseNoticeDays(typed)).toBe('invalid');
    }
  });
});
