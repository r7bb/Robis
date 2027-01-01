import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  contracts,
  listsPaperDue,
  NOTIFICATION_CHANGES,
  PAPERS_DUE_AHEAD_DAYS,
  type PapersDueItem,
  type PapersDueMeeting,
  paperDueKey,
  paperDueOf,
  paperLate,
  papersDueAllowed,
  papersDueLatestOn,
  remindsPaperDue,
  waitsForPaper,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { lineOf } from '@robis/worker/notification-mail';

/**
 * A meeting's papers deadline, without a database: when an item waits for
 * its paper, when it is late in the meeting's own time zone, when Your day
 * lists it and the reminder goes, and what each says in English and Spanish.
 */

/** A meeting at 18:00 UTC on Tuesday 12 January 2027, papers due Friday 8 January. */
const meeting = (change: Partial<PapersDueMeeting> = {}): PapersDueMeeting => ({
  startsAt: new Date('2027-01-12T18:00:00Z'),
  durationMinutes: 60,
  timeZone: 'UTC',
  repeatCount: null,
  papersDueOn: '2027-01-08',
  canceled: false,
  ...change,
});

const item = (change: Partial<PapersDueItem> = {}): PapersDueItem => ({
  presenterId: 'ana',
  hasDocument: false,
  closed: false,
  ...change,
});

const at = (iso: string) => new Date(iso);

describe('the latest day a deadline may be', () => {
  test('is the meeting’s day in its own time zone', () => {
    expect(papersDueLatestOn(meeting())).toBe('2027-01-12');
    // 18:00 UTC on the 12th is already the 13th in Auckland.
    expect(papersDueLatestOn(meeting({ timeZone: 'Pacific/Auckland' }))).toBe('2027-01-13');
  });

  test('is the last week’s day for a weekly meeting', () => {
    expect(papersDueLatestOn(meeting({ repeatCount: 3 }))).toBe('2027-01-26');
  });

  test.each([
    ['a day before the meeting', '2027-01-11', true],
    ['the meeting’s own day', '2027-01-12', true],
    ['the day after it', '2027-01-13', false],
  ])('allows %s: %s', (_case, day, allowed) => {
    expect(papersDueAllowed(day, meeting())).toBe(allowed);
  });
});

describe('an item waits for its paper', () => {
  const now = at('2027-01-05T09:00:00Z');

  test('with a deadline, a presenter and no document', () => {
    expect(waitsForPaper(meeting(), item(), false, now)).toBe(true);
  });

  test.each([
    ['the meeting has no deadline', meeting({ papersDueOn: null }), item()],
    ['the meeting was called off', meeting({ canceled: true }), item()],
    ['the meeting has started', meeting({ startsAt: at('2027-01-05T08:00:00Z') }), item()],
    ['nobody presents it', meeting(), item({ presenterId: null })],
    ['a document is linked', meeting(), item({ hasDocument: true })],
    ['the meeting moved before its deadline', meeting({ papersDueOn: '2027-01-13' }), item()],
  ])('not when %s', (_case, m, i) => {
    expect(waitsForPaper(m, i, true, now)).toBe(false);
  });

  test('a weekly meeting keeps waiting until its last week starts', () => {
    const weekly = meeting({ startsAt: at('2027-01-01T18:00:00Z'), repeatCount: 2 });
    expect(waitsForPaper(weekly, item(), false, now)).toBe(true);
    expect(waitsForPaper(weekly, item(), false, at('2027-01-08T18:00:00Z'))).toBe(false);
  });

  test('a closed session item only for a reader who may read it in full', () => {
    expect(waitsForPaper(meeting(), item({ closed: true }), true, now)).toBe(true);
    expect(waitsForPaper(meeting(), item({ closed: true }), false, now)).toBe(false);
    expect(paperDueOf(meeting(), item({ closed: true }), false, now)).toBeNull();
  });
});

describe('due or late', () => {
  test.each([
    ['the day before the deadline', '2027-01-07T23:59:00Z', false],
    ['the deadline day itself, first thing', '2027-01-08T00:00:00Z', false],
    ['the deadline day itself, last thing', '2027-01-08T23:59:00Z', false],
    ['the day after it', '2027-01-09T00:00:00Z', true],
  ])('on %s, late is %s', (_case, iso, late) => {
    expect(paperLate('2027-01-08', 'UTC', at(iso))).toBe(late);
    expect(paperDueOf(meeting(), item(), false, at(iso))).toEqual({ dueOn: '2027-01-08', late });
  });

  test('reads the day in the meeting’s own time zone', () => {
    // 12:00 UTC on the 8th is already the 9th in Auckland, still the 8th in Los Angeles.
    const noon = at('2027-01-08T12:00:00Z');
    expect(paperLate('2027-01-08', 'Pacific/Auckland', noon)).toBe(true);
    expect(paperLate('2027-01-08', 'America/Los_Angeles', noon)).toBe(false);
    // 05:00 UTC on the 9th is still the 8th in Los Angeles.
    expect(paperLate('2027-01-08', 'America/Los_Angeles', at('2027-01-09T05:00:00Z'))).toBe(false);
    expect(paperLate('2027-01-08', 'America/Los_Angeles', at('2027-01-09T08:00:00Z'))).toBe(true);
  });

  test('says nothing for an item with a document', () => {
    const now = at('2027-01-09T09:00:00Z');
    expect(paperDueOf(meeting(), item({ hasDocument: true }), true, now)).toBeNull();
  });
});

describe('Your day lists a waiting item', () => {
  test('from a week before the deadline on, late ones included', () => {
    expect(PAPERS_DUE_AHEAD_DAYS).toBe(7);
    expect(listsPaperDue('2027-01-08', 'UTC', at('2026-12-31T23:59:00Z'))).toBe(false);
    expect(listsPaperDue('2027-01-08', 'UTC', at('2027-01-01T00:00:00Z'))).toBe(true);
    expect(listsPaperDue('2027-01-08', 'UTC', at('2027-01-08T12:00:00Z'))).toBe(true);
    expect(listsPaperDue('2027-01-08', 'UTC', at('2027-01-10T12:00:00Z'))).toBe(true);
  });

  test('counting the week in the meeting’s zone', () => {
    const lateOn31st = at('2026-12-31T12:00:00Z');
    expect(listsPaperDue('2027-01-08', 'UTC', lateOn31st)).toBe(false);
    expect(listsPaperDue('2027-01-08', 'Pacific/Kiritimati', lateOn31st)).toBe(true);
  });
});

describe('the reminder', () => {
  test('goes on the day before the deadline only, in the meeting’s zone', () => {
    expect(remindsPaperDue('2027-01-08', 'UTC', at('2027-01-06T23:00:00Z'))).toBe(false);
    expect(remindsPaperDue('2027-01-08', 'UTC', at('2027-01-07T00:10:00Z'))).toBe(true);
    expect(remindsPaperDue('2027-01-08', 'UTC', at('2027-01-07T23:50:00Z'))).toBe(true);
    expect(remindsPaperDue('2027-01-08', 'UTC', at('2027-01-08T09:00:00Z'))).toBe(false);
    // 20:00 UTC on the 6th is the 7th in Auckland.
    expect(remindsPaperDue('2027-01-08', 'Pacific/Auckland', at('2027-01-06T20:00:00Z'))).toBe(
      true,
    );
  });

  test('is named once for each item and deadline', () => {
    expect(paperDueKey('item-1', '2027-01-08')).toBe('agenda_item:item-1:paper_due:2027-01-08');
    expect(paperDueKey('item-1', '2027-01-09')).not.toBe(paperDueKey('item-1', '2027-01-08'));
  });
});

describe('the words', () => {
  test('on the agenda and in the pack, in English and Spanish', () => {
    expect(translate('en', 'meetingAgenda.paperDue', { day: 'Fri 8 Jan' })).toBe(
      'Paper due Fri 8 Jan',
    );
    expect(translate('en', 'meetingAgenda.paperLate')).toBe('Paper late');
    expect(translate('es', 'meetingAgenda.paperDue', { day: 'vie 8 ene' })).toBe(
      'Documento para el vie 8 ene',
    );
    expect(translate('es', 'meetingAgenda.paperLate')).toBe('Documento con retraso');
  });

  test('in the agenda editor, in English and Spanish', () => {
    expect(translate('en', 'meetingAgenda.papersDueLabel')).toBe('Papers due');
    expect(translate('en', 'meetingAgenda.papersDueClear')).toBe('No deadline');
    expect(translate('en', 'meetingAgenda.papersDueLine', { day: 'Fri 8 Jan' })).toBe(
      'Papers due Fri 8 Jan',
    );
    expect(translate('es', 'meetingAgenda.papersDueLabel')).toBe('Plazo de la documentación');
    expect(translate('es', 'meetingAgenda.papersDueClear')).toBe('Sin plazo');
  });

  test('on Your day, in English and Spanish', () => {
    expect(translate('en', 'papersDue.day.heading')).toBe('Papers to hand in');
    expect(translate('en', 'papersDue.day.title', { item: 'Budget' })).toBe(
      'Add your paper for Budget',
    );
    expect(
      translate('en', 'papersDue.day.due', { day: 'Fri 8 Jan', meeting: 'AGM', workspace: 'HT' }),
    ).toBe('Due Fri 8 Jan for AGM, HT');
    expect(
      translate('en', 'papersDue.day.late', { day: 'Fri 8 Jan', meeting: 'AGM', workspace: 'HT' }),
    ).toBe('Late: was due Fri 8 Jan for AGM, HT');
    expect(translate('es', 'papersDue.day.heading')).toBe('Documentos por entregar');
    expect(translate('es', 'papersDue.day.title', { item: 'Presupuesto' })).toBe(
      'Añade tu documento para Presupuesto',
    );
  });

  test('the trail says the deadline was set or cleared', () => {
    expect(describeEvent('meeting.papers_due_set', { title: 'AGM', on: '2027-01-08' })).toBe(
      'set the papers deadline for AGM',
    );
    expect(describeEvent('meeting.papers_due_set', { title: 'AGM', on: null })).toBe(
      'cleared the papers deadline for AGM',
    );
    expect(describeEvent('meeting.papers_due_set', { title: 'AGM', on: null }, 'es')).toBe(
      'quitó el plazo de la documentación de AGM',
    );
  });
});

describe('the reminder notice', () => {
  const payload = {
    meetingId: 'm1',
    itemId: 'i1',
    title: 'AGM',
    body: 'Budget',
    dueOn: '2027-01-08',
    change: 'paper_due',
  };

  test('is a change the notifications list knows', () => {
    expect(NOTIFICATION_CHANGES).toContain('paper_due');
    const list = contracts['notifications.list'].response as unknown as {
      shape: {
        notifications: {
          element: { shape: { payload: { safeParse(v: unknown): { success: boolean } } } };
        };
      };
    };
    expect(list.shape.notifications.element.shape.payload.safeParse(payload).success).toBe(true);
  });

  test('the inbox says it, nobody to name, with the meeting and the item', () => {
    const entry = { kind: 'meeting', workspaceId: 'ws', actorName: null, payload };
    expect(describeNotification(entry)).toEqual({
      actor: 'Your paper is due tomorrow for',
      did: '',
      subject: 'AGM',
      body: 'Budget',
    });
    expect(describeNotification(entry, undefined, undefined, 'es')).toMatchObject({
      actor: 'Tu documento vence mañana para',
      body: 'Budget',
    });
  });

  test('the email line says the same, in the reader’s language', () => {
    const line = lineOf('https://robis.example', {
      id: 'n1',
      userId: 'u1',
      kind: 'meeting',
      workspaceId: 'w1',
      actor: null,
      payload: JSON.stringify(payload),
    });
    expect(notificationLine(line)).toBe('Your paper for AGM is due tomorrow: Budget');
    expect(notificationLine(line, 'es')).toBe('Tu documento para AGM vence mañana: Budget');
  });
});
