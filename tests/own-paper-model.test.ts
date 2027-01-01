import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  contracts,
  NOTIFICATION_CHANGES,
  type OwnPaperAsker,
  type OwnPaperItem,
  type OwnPaperMeeting,
  offersOwnPaper,
  ownPaperRefusal,
  paperAddedKey,
} from '@robis/shared';
import {
  agendaOpensAt,
  ownPaperAction,
  ownPaperAnchor,
  ownPaperOpensAt,
} from '@robis/web/features/meetings/agenda/agenda-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { lineOf } from '@robis/worker/notification-mail';

/**
 * A presenter's own paper, without a database: who may link an item's
 * paper and when, what the agenda card offers, where Your day's link opens,
 * and what the buttons, the organiser's notice and the trail say, in
 * English and Spanish.
 */

const now = new Date('2027-01-05T12:00:00Z');

/** A meeting on Tuesday 12 January 2027, neither called off nor started. */
const meeting = (change: Partial<OwnPaperMeeting> = {}): OwnPaperMeeting => ({
  startsAt: new Date('2027-01-12T18:00:00Z'),
  durationMinutes: 60,
  timeZone: 'UTC',
  repeatCount: null,
  canceled: false,
  ...change,
});

const item = (change: Partial<OwnPaperItem> = {}): OwnPaperItem => ({
  presenterId: 'ana',
  closed: false,
  ...change,
});

const asker = (change: Partial<OwnPaperAsker> = {}): OwnPaperAsker => ({
  id: 'ana',
  agent: false,
  manages: false,
  readsClosed: true,
  ...change,
});

describe('who may set an item’s paper', () => {
  test.each([
    ['the presenter', asker(), item(), meeting(), null],
    [
      'the organiser or an admin, who presents nothing',
      asker({ id: 'org', manages: true }),
      item(),
      meeting(),
      null,
    ],
    ['a guest presenting an open item', asker({ readsClosed: false }), item(), meeting(), null],
    ['another member', asker({ id: 'ben' }), item(), meeting(), 'not_presenter'],
    [
      'anyone, for an item nobody presents',
      asker(),
      item({ presenterId: null }),
      meeting(),
      'not_presenter',
    ],
    [
      'an agent, even one that manages',
      asker({ agent: true, manages: true }),
      item(),
      meeting(),
      'agent',
    ],
    [
      'a guest presenting a closed item',
      asker({ readsClosed: false }),
      item({ closed: true }),
      meeting(),
      'closed_needs_member',
    ],
    [
      'a guest, on a closed item they do not present',
      asker({ id: 'gus', readsClosed: false }),
      item({ closed: true }),
      meeting(),
      'closed_needs_member',
    ],
    ['a member presenting a closed item', asker(), item({ closed: true }), meeting(), null],
    [
      'anyone, for a meeting called off',
      asker({ manages: true }),
      item(),
      meeting({ canceled: true }),
      'meeting_canceled',
    ],
    [
      'anyone, once the meeting has started',
      asker(),
      item(),
      meeting({ startsAt: new Date('2027-01-05T11:00:00Z') }),
      'meeting_started',
    ],
    [
      'the presenter of a weekly meeting whose first week has started',
      asker(),
      item(),
      meeting({ startsAt: new Date('2027-01-05T11:00:00Z'), repeatCount: 3 }),
      null,
    ],
  ] as const)('%s', (_who, who, one, at, refusal) => {
    expect(ownPaperRefusal(who, one, at, now)).toBe(refusal);
  });

  test('the agenda card offers it only to the presenter, where they may', () => {
    const reader = { id: 'ana', agent: false, readsClosed: true };
    expect(offersOwnPaper(reader, item(), meeting(), now)).toBe(true);
    expect(offersOwnPaper({ ...reader, id: 'org' }, item(), meeting(), now)).toBe(false);
    expect(offersOwnPaper(reader, item({ presenterId: null }), meeting(), now)).toBe(false);
    expect(offersOwnPaper({ ...reader, agent: true }, item(), meeting(), now)).toBe(false);
    expect(
      offersOwnPaper({ ...reader, readsClosed: false }, item({ closed: true }), meeting(), now),
    ).toBe(false);
    expect(offersOwnPaper(reader, item(), meeting({ canceled: true }), now)).toBe(false);
  });

  test('the organiser hears once for each document', () => {
    expect(paperAddedKey('i1')).toBe('agenda_item:i1:paper_added');
    expect(paperAddedKey('i2')).not.toBe(paperAddedKey('i1'));
  });
});

describe('on the agenda card and Your day', () => {
  test('the button adds a paper, or changes the one linked', () => {
    expect(ownPaperAction({ document: null })).toBe('add');
    expect(ownPaperAction({ document: { id: 'd1', title: 'Report' } })).toBe('change');
  });

  test('Your day’s link opens the agenda at the item’s picker', () => {
    const hash = `#${ownPaperAnchor('m1', 'i1')}`;
    expect(hash).toBe('#agenda-m1-paper-i1');
    expect(agendaOpensAt(hash, 'm1')).toBe(true);
    expect(agendaOpensAt('#agenda-m1', 'm1')).toBe(true);
    expect(agendaOpensAt('#agenda-m2-paper-i1', 'm1')).toBe(false);
    expect(agendaOpensAt('#agenda-m12', 'm1')).toBe(false);
    expect(agendaOpensAt('', 'm1')).toBe(false);
    expect(ownPaperOpensAt(hash, 'm1', 'i1')).toBe(true);
    expect(ownPaperOpensAt(hash, 'm1', 'i2')).toBe(false);
    expect(ownPaperOpensAt('#agenda-m1', 'm1', 'i1')).toBe(false);
  });

  test('the buttons, in English and Spanish', () => {
    expect(translate('en', 'meetingAgenda.ownPaper.add')).toBe('Add your paper');
    expect(translate('en', 'meetingAgenda.ownPaper.addLabel', { item: 'Budget' })).toBe(
      'Add your paper for Budget',
    );
    expect(translate('en', 'meetingAgenda.ownPaper.change')).toBe('Change paper');
    expect(translate('en', 'meetingAgenda.ownPaper.changeLabel', { item: 'Budget' })).toBe(
      'Change paper for Budget',
    );
    expect(translate('en', 'meetingAgenda.ownPaper.remove')).toBe('Take it off');
    expect(translate('en', 'meetingAgenda.ownPaper.removeLabel', { title: 'Report' })).toBe(
      'Take it off: Report',
    );
    expect(translate('es', 'meetingAgenda.ownPaper.add')).toBe('Añade tu documento');
    expect(translate('es', 'meetingAgenda.ownPaper.change')).toBe('Cambiar el documento');
    expect(translate('es', 'meetingAgenda.ownPaper.remove')).toBe('Quitarlo');
    expect(translate('es', 'meetingAgenda.ownPaper.addLabel', { item: 'Presupuesto' })).toBe(
      'Añade tu documento para Presupuesto',
    );
  });

  test('every label begins with the words on its button', () => {
    for (const locale of ['en', 'es'] as const) {
      for (const [shown, label] of [
        ['add', 'addLabel'],
        ['change', 'changeLabel'],
        ['remove', 'removeLabel'],
      ] as const) {
        const words = translate(locale, `meetingAgenda.ownPaper.${shown}`);
        const said = translate(locale, `meetingAgenda.ownPaper.${label}`, {
          item: 'X',
          title: 'X',
        });
        expect(said.startsWith(words)).toBe(true);
      }
    }
  });
});

describe('the organiser’s notice', () => {
  const payload = {
    meetingId: 'm1',
    itemId: 'i1',
    title: 'AGM',
    body: 'Budget',
    change: 'paper_added',
  };

  test('is a change the notifications list knows', () => {
    expect(NOTIFICATION_CHANGES).toContain('paper_added');
    const list = contracts['notifications.list'].response as unknown as {
      shape: {
        notifications: {
          element: { shape: { payload: { safeParse(v: unknown): { success: boolean } } } };
        };
      };
    };
    expect(list.shape.notifications.element.shape.payload.safeParse(payload).success).toBe(true);
  });

  test('the inbox names who added it, the meeting and the item', () => {
    const entry = { kind: 'meeting', workspaceId: 'ws', actorName: 'Ana', payload };
    expect(describeNotification(entry)).toEqual({
      actor: 'Ana',
      did: 'added a paper for',
      subject: 'AGM',
      body: 'Budget',
    });
    expect(describeNotification(entry, undefined, undefined, 'es')).toMatchObject({
      did: 'añadió un documento para',
      body: 'Budget',
    });
    const { body: _body, ...closed } = payload;
    expect(describeNotification({ ...entry, payload: closed }).body).toBeUndefined();
  });

  test('the email line says the same, in the reader’s language', () => {
    const row = {
      id: 'n1',
      userId: 'u1',
      kind: 'meeting',
      workspaceId: 'w1',
      actor: 'Ana',
      payload: JSON.stringify(payload),
    };
    const line = lineOf('https://robis.example', row);
    expect(notificationLine(line)).toBe('Ana added a paper for AGM: Budget');
    expect(notificationLine(line, 'es')).toBe('Ana añadió un documento para AGM: Budget');
    const { body: _body, ...closed } = payload;
    const bare = lineOf('https://robis.example', { ...row, payload: JSON.stringify(closed) });
    expect(notificationLine(bare)).toBe('Ana added a paper for AGM');
  });
});

describe('the trail', () => {
  test('says a paper was linked or taken off, and for which meeting', () => {
    expect(describeEvent('meeting.agenda_paper_set', { title: 'AGM', linked: true })).toBe(
      'linked the paper for an agenda item of AGM',
    );
    expect(describeEvent('meeting.agenda_paper_set', { title: 'AGM', linked: false })).toBe(
      'took the paper off an agenda item of AGM',
    );
    expect(describeEvent('meeting.agenda_paper_set', { title: 'AGM', linked: true }, 'es')).toBe(
      'enlazó el documento de un punto del orden del día de AGM',
    );
  });
});
