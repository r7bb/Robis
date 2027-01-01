import { describe, expect, test } from 'bun:test';
import { changedSinceSent, paperChangedKey } from '@robis/api/meeting-paper-read-state';
import { notificationLine } from '@robis/mailer';
import { contracts, NOTIFICATION_CHANGES } from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { lineOf } from '@robis/worker/notification-mail';

/**
 * Telling the people asked that a sent paper changed, without a database:
 * when a paper shows as changed since sent, the key that tells of each
 * version once, and what the inbox, the email and the trail say, in
 * English and Spanish.
 */

const SENT = 'a'.repeat(64);
const NOW = 'b'.repeat(64);

describe('a paper changed since it was sent', () => {
  test.each([
    ['words changed since sent', SENT, NOW, true],
    ['words as sent', SENT, SENT, false],
    ['added after sending (none kept)', null, NOW, false],
    ['not on the list of sent versions', undefined, NOW, false],
    ['words now unknown', SENT, undefined, false],
  ] as const)('%s', (_name, sent, now, changed) => {
    expect(changedSinceSent(sent, now)).toBe(changed);
  });
});

describe('the key that tells of a version once', () => {
  test('names the meeting, the paper and the start of the version', () => {
    expect(paperChangedKey('m1', 'd1', NOW)).toBe(`meeting:m1:paper:d1:changed:${'b'.repeat(16)}`);
  });

  test('differs for other words, so a second change is news again', () => {
    expect(paperChangedKey('m1', 'd1', SENT)).not.toBe(paperChangedKey('m1', 'd1', NOW));
  });
});

describe('the notice', () => {
  const payload = {
    meetingId: 'm1',
    title: 'AGM',
    body: 'Accounts',
    change: 'paper_changed',
  };

  test('is a change the notifications list knows', () => {
    expect(NOTIFICATION_CHANGES).toContain('paper_changed');
    const list = contracts['notifications.list'].response as unknown as {
      shape: {
        notifications: {
          element: { shape: { payload: { safeParse(v: unknown): { success: boolean } } } };
        };
      };
    };
    expect(list.shape.notifications.element.shape.payload.safeParse(payload).success).toBe(true);
  });

  test('the inbox says who told, of which meeting, and names the paper', () => {
    const item = { kind: 'meeting', workspaceId: 'ws', actorName: 'Ana', payload };
    expect(describeNotification(item)).toEqual({
      actor: 'Ana',
      did: 'says a paper changed for',
      subject: 'AGM',
      body: 'Accounts',
    });
    expect(describeNotification(item, undefined, undefined, 'es')).toMatchObject({
      did: 'avisa de que cambió un documento de',
      body: 'Accounts',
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
    expect(notificationLine(line)).toBe('Ana says a paper changed for AGM: Accounts');
    expect(notificationLine(line, 'es')).toBe(
      'Ana avisa de que cambió un documento de AGM: Accounts',
    );
  });

  test('the trail names the meeting only', () => {
    expect(describeEvent('meeting.paper_change_told', { title: 'AGM', told: 2 })).toBe(
      'told the people asked that a paper changed for AGM',
    );
  });
});

describe('the panel’s words', () => {
  test('the button’s name begins with what it shows, and the count reads well', () => {
    const shown = translate('en', 'meetingPapers.tellChanged');
    expect(translate('en', 'meetingPapers.tellChangedLabel', { title: 'Accounts' })).toBe(
      `${shown}: Accounts`,
    );
    expect(translatePlural('en', 'meetingPapers.toldChanged', 1)).toBe('Told 1 person it changed.');
    const mostrado = translate('es', 'meetingPapers.tellChanged');
    expect(translate('es', 'meetingPapers.tellChangedLabel', { title: 'Cuentas' })).toBe(
      `${mostrado}: Cuentas`,
    );
    expect(translatePlural('es', 'meetingPapers.toldChanged', 3)).toBe(
      'Se avisó a 3 personas de que cambió.',
    );
  });
});
