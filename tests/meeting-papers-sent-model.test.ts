import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  contracts,
  lastMeetingStart,
  mayResendPapers,
  NOTIFICATION_CHANGES,
  PAPERS_RESEND_HOURS,
  papersSendableAgainAt,
  papersToTell,
} from '@robis/shared';
import { sendState } from '@robis/web/features/meetings/papers/papers-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { lineOf } from '@robis/worker/notification-mail';

/**
 * Sending a meeting's papers, without a database: who is told and how many
 * each may read, the rule of once a day, when the panel offers to send,
 * and what the inbox, the email and the trail say, in English and Spanish.
 */

const HOUR = 3_600_000;
const sentAt = new Date('2026-12-30T09:00:00Z');

describe('who is told the papers are ready', () => {
  const readers = [
    { userId: 'sender', response: 'yes', papers: 3 },
    { userId: 'ana', response: 'pending', papers: 3 },
    { userId: 'ben', response: 'maybe', papers: 2 },
    { userId: 'cal', response: 'no', papers: 3 },
    { userId: 'dee', response: 'yes', papers: 0 },
  ];

  test('everyone asked who has not declined, each with the papers they may open, not the sender', () => {
    expect(papersToTell(readers, 'sender')).toEqual([
      { userId: 'ana', papers: 3 },
      { userId: 'ben', papers: 2 },
    ]);
  });

  test('someone who may open none of the papers is not told, and the list given is left alone', () => {
    const before = structuredClone(readers);
    expect(papersToTell(readers, 'nobody').map((one) => one.userId)).toEqual([
      'sender',
      'ana',
      'ben',
    ]);
    expect(readers).toEqual(before);
  });
});

describe('once a day at most', () => {
  test.each([
    [null, true],
    [1, false],
    [PAPERS_RESEND_HOURS - 0.01, false],
    [PAPERS_RESEND_HOURS, true],
    [PAPERS_RESEND_HOURS + 5, true],
  ])('sent %p hours ago, they may go again: %p', (hoursAgo, may) => {
    const now = new Date(sentAt.getTime() + (hoursAgo ?? 0) * HOUR);
    expect(mayResendPapers(hoursAgo === null ? null : sentAt, now)).toBe(may);
  });

  test('they may go again a day after they were sent; never sent, there is no wait', () => {
    expect(papersSendableAgainAt(sentAt)?.toISOString()).toBe('2026-12-31T09:00:00.000Z');
    expect(papersSendableAgainAt(null)).toBeNull();
  });
});

describe('until when papers may go out', () => {
  const weekly = {
    startsAt: new Date('2026-12-10T09:00:00Z'),
    durationMinutes: 60,
    timeZone: 'Europe/London',
    repeatCount: 6,
  };

  test('a weekly meeting until its last week starts; a one-off until it starts', () => {
    expect(lastMeetingStart(weekly).toISOString()).toBe('2027-01-14T09:00:00.000Z');
    expect(lastMeetingStart({ ...weekly, repeatCount: null }).toISOString()).toBe(
      '2026-12-10T09:00:00.000Z',
    );
  });
});

describe('what the Papers panel offers', () => {
  const now = new Date('2026-12-31T08:00:00Z');
  const answer = {
    canSend: true,
    papers: [{}, {}],
    papersSentAt: null as string | null,
    meeting: { canceled: false, lastStartsAt: '2027-01-05T18:00:00Z' },
  };

  test('Send the papers, then Send them again a day on', () => {
    expect(sendState(answer, now)).toEqual({ kind: 'send', again: false });
    const dayOld = { ...answer, papersSentAt: '2026-12-30T07:00:00Z' };
    expect(sendState(dayOld, now)).toEqual({ kind: 'send', again: true });
  });

  test('within the day, when they may go again', () => {
    const recent = { ...answer, papersSentAt: '2026-12-31T06:00:00Z' };
    expect(sendState(recent, now)).toEqual({
      kind: 'wait',
      until: new Date('2027-01-01T06:00:00Z'),
    });
  });

  test.each([
    ['someone who may not send them', { canSend: false }],
    ['a meeting with no papers', { papers: [] }],
    ['a meeting called off', { meeting: { canceled: true, lastStartsAt: '2027-01-05T18:00:00Z' } }],
    [
      'a meeting whose last week has started',
      { meeting: { canceled: false, lastStartsAt: '2026-12-31T08:00:00Z' } },
    ],
  ])('nothing for %s', (_case, change) => {
    expect(sendState({ ...answer, ...change }, now)).toEqual({ kind: 'hidden' });
  });

  test('says so in English and Spanish', () => {
    expect(translate('en', 'meetingPapers.send')).toBe('Send the papers');
    expect(translate('en', 'meetingPapers.sendAgain')).toBe('Send them again');
    expect(translate('en', 'meetingPapers.sentAt', { when: '2 hours ago' })).toBe(
      'Sent 2 hours ago',
    );
    expect(translatePlural('en', 'meetingPapers.told', 1)).toBe('Told 1 person they are ready.');
    expect(translatePlural('en', 'meetingPapers.told', 4)).toBe('Told 4 people they are ready.');
    expect(translate('es', 'meetingPapers.send')).toBe('Enviar la documentación');
    expect(translate('es', 'meetingPapers.sendAgain')).toBe('Enviarla de nuevo');
    expect(translate('es', 'meetingPapers.sentAt', { when: 'hace 2 horas' })).toBe(
      'Enviada hace 2 horas',
    );
    expect(translatePlural('es', 'meetingPapers.told', 4)).toBe(
      'Se avisó a 4 personas de que está lista.',
    );
  });
});

describe('the notice', () => {
  const payload = { meetingId: 'm1', title: 'AGM', change: 'papers_sent', papers: 3 };

  test('is a change the notifications list knows, with its count', () => {
    expect(NOTIFICATION_CHANGES).toContain('papers_sent');
    const list = contracts['notifications.list'].response as unknown as {
      shape: {
        notifications: {
          element: { shape: { payload: { safeParse(v: unknown): { success: boolean } } } };
        };
      };
    };
    const check = list.shape.notifications.element.shape.payload;
    expect(check.safeParse(payload).success).toBe(true);
    expect(check.safeParse({ ...payload, papers: 'three' }).success).toBe(false);
  });

  test('the inbox says who sent the papers and how many are yours to read', () => {
    const item = { kind: 'meeting', workspaceId: 'ws', actorName: 'Ana', payload };
    expect(describeNotification(item)).toEqual({
      actor: 'Ana',
      did: 'sent the papers for',
      subject: 'AGM',
      body: '3 to read',
    });
    expect(describeNotification(item, undefined, undefined, 'es')).toMatchObject({
      did: 'envió la documentación de',
      body: '3 por leer',
    });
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
    expect(line.papers).toBe('3');
    expect(notificationLine(line)).toBe('Ana sent the papers for AGM: 3 to read');
    expect(notificationLine(line, 'es')).toBe('Ana envió la documentación de AGM: 3 por leer');
    const { papers: _papers, ...uncounted } = line;
    expect(notificationLine(uncounted)).toBe('Ana sent the papers for AGM');
  });

  test('the trail says the papers were sent, and for which meeting', () => {
    expect(describeEvent('meeting.papers_sent', { title: 'AGM', told: 4 })).toBe(
      'sent the papers for AGM',
    );
  });
});
