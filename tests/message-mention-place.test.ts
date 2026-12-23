import { describe, expect, test } from 'bun:test';
import { mentionPlace } from '@robis/api/message-mentions';
import { mentionMail } from '@robis/mailer';
import { describeNotification } from '@robis/web/lib/notification-text.ts';

/**
 * Where a chat mention says it was: the room, and for words sent to several
 * rooms at once, how many more rooms they went to, so one notice stands
 * for them all.
 */

describe('the place a chat mention names', () => {
  test('one room is named on its own', () => {
    expect(mentionPlace('general', 0)).toBe('#general');
  });

  test('one more room, and several more, are counted after the first', () => {
    expect(mentionPlace('general', 1)).toBe('#general and 1 more room');
    expect(mentionPlace('general', 2)).toBe('#general and 2 more rooms');
    expect(mentionPlace('general', 9)).toBe('#general and 9 more rooms');
  });

  test('the inbox reads it as a mention in those rooms', () => {
    const said = describeNotification({
      kind: 'mention',
      workspaceId: '00000000-0000-4000-8000-000000000001',
      actorName: 'Ana',
      payload: {
        channelId: '00000000-0000-4000-8000-000000000002',
        messageId: '00000000-0000-4000-8000-000000000003',
        title: mentionPlace('general', 2),
        excerpt: '@bob the release notes are up',
      },
    });
    expect(said).toMatchObject({
      actor: 'Ana',
      did: 'mentioned you',
      subject: '#general and 2 more rooms',
      body: '@bob the release notes are up',
    });
  });

  test('the mail says the same', () => {
    const mail = mentionMail(
      'bob@robis.test',
      {
        actor: 'Ana',
        title: mentionPlace('general', 2),
        excerpt: 'See the notes',
        link: 'https://robis.example/m',
      },
      { unsubscribe: 'https://robis.example/u', settings: 'https://robis.example/s' },
    );
    expect(mail.subject).toBe('Ana mentioned you on #general and 2 more rooms');
  });
});
