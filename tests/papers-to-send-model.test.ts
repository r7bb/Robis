import { describe, expect, test } from 'bun:test';
import {
  contracts,
  hasPapersToSend,
  PAPERS_TO_SEND_AHEAD_DAYS,
  type PapersToSendMeeting,
  papersToSendStart,
} from '@robis/shared';
import {
  papersAnchor,
  papersOpensAt,
  papersToSendHref,
  papersToSendLine,
  papersToSendWarns,
} from '@robis/web/features/meetings/papers/papers-to-send-model.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * The organiser's papers nudge on Your day, without a database: which
 * coming meetings it lists and from when, where its link opens, and what
 * its row says in English and Spanish, also while nobody would be told.
 */

const now = new Date('2027-01-05T12:00:00Z');
const HOUR = 3_600_000;

/** A meeting two days from now, standing, its papers not yet sent. */
const meeting = (change: Partial<PapersToSendMeeting> = {}): PapersToSendMeeting => ({
  startsAt: new Date(now.getTime() + 48 * HOUR),
  durationMinutes: 60,
  timeZone: 'UTC',
  repeatCount: null,
  canceled: false,
  papersSentAt: null,
  ...change,
});

describe('which meetings the nudge lists', () => {
  test('looks a week ahead', () => {
    expect(PAPERS_TO_SEND_AHEAD_DAYS).toBe(7);
  });

  test.each([
    ['a meeting two days out', meeting(), new Date(now.getTime() + 48 * HOUR)],
    [
      'one starting within the week',
      meeting({ startsAt: new Date(now.getTime() + 160 * HOUR) }),
      new Date(now.getTime() + 160 * HOUR),
    ],
    [
      'one more than a week out',
      meeting({ startsAt: new Date(now.getTime() + 8 * 24 * HOUR) }),
      null,
    ],
    ['one called off', meeting({ canceled: true }), null],
    ['one whose papers were sent', meeting({ papersSentAt: new Date(now.getTime() - HOUR) }), null],
    ['one that has started', meeting({ startsAt: new Date(now.getTime() - 10 * 60_000) }), null],
    ['one that has ended', meeting({ startsAt: new Date(now.getTime() - 48 * HOUR) }), null],
  ])('%s', (_name, given, expected) => {
    expect(papersToSendStart(given, now)).toEqual(expected);
  });

  test('a weekly meeting under way is named by its next week', () => {
    const started = new Date(now.getTime() - 24 * HOUR);
    const weekly = meeting({ startsAt: started, repeatCount: 3 });
    expect(papersToSendStart(weekly, now)).toEqual(new Date(started.getTime() + 7 * 24 * HOUR));
  });

  test('a weekly meeting whose last week has started is not listed', () => {
    const started = new Date(now.getTime() - 14 * 24 * HOUR - HOUR);
    expect(papersToSendStart(meeting({ startsAt: started, repeatCount: 3 }), now)).toBeNull();
  });

  test.each([
    [{ papers: 2, waiting: 0 }, true],
    [{ papers: 0, waiting: 1 }, true],
    [{ papers: 0, waiting: 0 }, false],
  ])('%o has something to chase or send: %p', (counts, expected) => {
    expect(hasPapersToSend(counts)).toBe(expected);
  });

  test('the route is a person’s own, with no workspace in its path', () => {
    const route = contracts['meetingPapers.toSendMine'];
    expect(route.method).toBe('GET');
    expect(route.path).toBe('/me/papers-to-send');
  });
});

describe('where its link opens', () => {
  test('at the meeting’s papers', () => {
    const hash = `#${papersAnchor('m1')}`;
    expect(hash).toBe('#papers-m1');
    expect(papersOpensAt(hash, 'm1')).toBe(true);
    expect(papersOpensAt('#papers-m12', 'm1')).toBe(false);
    expect(papersOpensAt('#agenda-m1', 'm1')).toBe(false);
    expect(papersOpensAt('', 'm1')).toBe(false);
  });

  test.each([
    [2, '/workspaces/w1/meetings#papers-m1'],
    [1, '/workspaces/w1/meetings#papers-m1'],
    [0, '/workspaces/w1/meetings#meeting-m1'],
  ])('with %p to tell, at %s', (recipients, expected) => {
    const row = { workspaceId: 'w1', meetingId: 'm1', papers: 2, waiting: 0, late: 0 };
    expect(papersToSendHref({ ...row, recipients })).toBe(expected);
  });
});

describe('what the row says', () => {
  test('the title, in English and Spanish', () => {
    expect(translate('en', 'papersToSend.day.title', { meeting: 'Board, January' })).toBe(
      'Send the papers for Board, January',
    );
    expect(translate('es', 'papersToSend.day.title', { meeting: 'Junta, enero' })).toBe(
      'Envía la documentación de Junta, enero',
    );
  });

  test.each([
    ['en', { papers: 3, waiting: 0, late: 0 }, '3 papers ready to send'],
    ['en', { papers: 1, waiting: 0, late: 0 }, '1 paper ready to send'],
    ['en', { papers: 3, waiting: 1, late: 0 }, '3 papers, 1 still due'],
    ['en', { papers: 1, waiting: 2, late: 2 }, '1 paper, 2 late'],
    ['en', { papers: 3, waiting: 2, late: 1 }, '3 papers, 1 still due, 1 late'],
    ['en', { papers: 0, waiting: 1, late: 0 }, 'No papers yet, 1 still due'],
    ['en', { papers: 0, waiting: 3, late: 3 }, 'No papers yet, 3 late'],
    ['es', { papers: 3, waiting: 0, late: 0 }, '3 documentos listos para enviar'],
    ['es', { papers: 1, waiting: 0, late: 0 }, '1 documento listo para enviar'],
    ['es', { papers: 1, waiting: 2, late: 0 }, '1 documento, 2 pendientes'],
    ['es', { papers: 2, waiting: 1, late: 1 }, '2 documentos, 1 con retraso'],
    ['es', { papers: 0, waiting: 1, late: 0 }, 'Aún sin documentos, 1 pendiente'],
  ] as const)('%s %o: %s', (locale, counts, expected) => {
    expect(papersToSendLine({ ...counts, recipients: 2 }, locale)).toBe(expected);
  });

  test.each([
    ['en', { papers: 2, waiting: 0, late: 0 }, 'Nobody would get them yet'],
    ['en', { papers: 1, waiting: 2, late: 1 }, 'Nobody would get them yet'],
    ['en', { papers: 0, waiting: 3, late: 3 }, 'Nobody would get them yet'],
    ['es', { papers: 2, waiting: 0, late: 0 }, 'Aún no la recibiría nadie'],
    ['es', { papers: 1, waiting: 2, late: 1 }, 'Aún no la recibiría nadie'],
  ] as const)('%s %o with nobody to tell: %s', (locale, counts, expected) => {
    expect(papersToSendLine({ ...counts, recipients: 0 }, locale)).toBe(expected);
  });

  test.each([
    [{ papers: 1, waiting: 2, late: 1, recipients: 2 }, true],
    [{ papers: 1, waiting: 2, late: 0, recipients: 2 }, false],
    [{ papers: 1, waiting: 2, late: 1, recipients: 0 }, false],
  ])('%o warns: %p', (counts, expected) => {
    expect(papersToSendWarns(counts)).toBe(expected);
  });

  test('never a dash or a middle dot', () => {
    for (const locale of ['en', 'es'] as const) {
      for (const recipients of [0, 2]) {
        const line = papersToSendLine({ papers: 3, waiting: 2, late: 1, recipients }, locale);
        expect(line).not.toMatch(/[\u2013\u2014\u00b7]/);
      }
    }
  });
});
