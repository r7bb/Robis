import { describe, expect, test } from 'bun:test';
import { contracts, draftMinutes, type MinutesRecord } from '@robis/shared';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * Meetings that belong to a board committee, without a database: what the
 * contracts take, the committee's line under the drafted minutes' title in
 * English and Spanish, and the words on the screens.
 */

const ID = '0b6f2a52-7c0e-4f1e-9d7b-5b8f9e2c1a01';

const record = (over: Partial<MinutesRecord> = {}): MinutesRecord => ({
  title: 'Audit review',
  startsAt: '2027-01-12T18:00:00.000Z',
  timeZone: 'Europe/London',
  agenda: null,
  agendaItems: [],
  notes: '',
  present: [],
  apologies: [],
  absent: [],
  quorum: { votingSeats: 0, present: 0, needed: 0, met: false },
  motions: [],
  decisions: [],
  resolutions: [],
  ...over,
});

describe('the contracts', () => {
  test('a meeting is scheduled in a committee by its id, or in none', () => {
    const create = contracts['meetings.create'].body;
    const base = { title: 'Audit review', startsAt: '2027-01-12T18:00:00.000Z' };
    expect(create.parse({ ...base, committeeId: ID }).committeeId).toBe(ID);
    expect(create.parse({ ...base, committeeId: null }).committeeId).toBeNull();
    expect(create.parse(base).committeeId).toBeUndefined();
    expect(create.safeParse({ ...base, committeeId: 'audit' }).success).toBe(false);
  });

  test('a change may set or clear the committee alone', () => {
    const update = contracts['meetings.update'].body;
    expect(update.parse({ committeeId: ID })).toEqual({ committeeId: ID });
    expect(update.parse({ committeeId: null })).toEqual({ committeeId: null });
    expect(update.safeParse({ committeeId: 'audit' }).success).toBe(false);
  });

  test('the list filters by a committee id, and nothing else', () => {
    const query = contracts['meetings.list'].query!;
    expect(query.parse({ committeeId: ID })).toMatchObject({ committeeId: ID });
    expect(query.parse({})).toEqual({});
    expect(query.safeParse({ committeeId: 'audit' }).success).toBe(false);
  });
});

describe('drafted minutes', () => {
  test('name the committee under the title, in English and Spanish', () => {
    const text = draftMinutes(record({ committee: '  Audit \n and risk ' }), 'en');
    expect(text).toStartWith(
      '# Minutes: Audit review\n\nCommittee: Audit and risk\n\nDate: 12 January 2027 at 18:00\n\n## Attendance',
    );
    expect(draftMinutes(record({ committee: 'Auditoría' }), 'es')).toStartWith(
      '# Actas: Audit review\n\nComisión: Auditoría\n\nFecha: ',
    );
  });

  test('say nothing of a committee for a meeting of none, as before', () => {
    for (const committee of [undefined, null, '']) {
      expect(draftMinutes(record({ committee }), 'en')).toStartWith(
        '# Minutes: Audit review\n\nDate: 12 January 2027 at 18:00\n\n## Attendance',
      );
    }
  });
});

describe('the words', () => {
  const keys = [
    'meeting.committee',
    'meeting.committeeField',
    'meeting.committeeNone',
    'meeting.committeeFilter',
    'meeting.committeeAll',
    'meeting.committeeEmpty',
    'meeting.committeeSave',
    'meeting.committeeSaved',
    'meeting.committeeSaveFailed',
    'committees.nextMeeting',
    'committees.noNextMeeting',
    'committees.held',
  ] as const;

  test('say it in Spanish with the register’s word, comisión', () => {
    for (const key of keys) {
      expect({ key, same: es[key] === en[key] }).toEqual({ key, same: false });
    }
    expect(translate('en', 'meeting.committee', { name: 'Audit' })).toBe('Committee: Audit');
    expect(translate('es', 'meeting.committee', { name: 'Audit' })).toBe('Comisión: Audit');
    expect(
      translate('es', 'committees.nextMeetingLink', { title: 'Revisión', day: 'mar, 12 ene' }),
    ).toBe('Revisión, mar, 12 ene');
  });

  test('use no dashes or straight apostrophes and claim nothing they cannot', () => {
    for (const words of [en, es]) {
      for (const key of [...keys, 'committees.nextMeetingLink'] as const) {
        expect(words[key]).not.toMatch(/[\u2013\u2014']/);
        expect(words[key]).not.toMatch(/complian|guarantee|secure|garantiz|segur/i);
      }
    }
  });
});
