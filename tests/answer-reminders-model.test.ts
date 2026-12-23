import { describe, expect, test } from 'bun:test';
import {
  ANSWER_REMINDER_CHOICES,
  ANSWER_REMINDER_LABELS,
  answerReminderDueAt,
  answersMessage,
  type ConversationLine,
  isAnswered,
} from '@robis/shared';
import {
  describeNotification,
  noAnswerSentence,
  notificationHref,
} from '@robis/web/lib/notification-text.ts';
import { whyPriority } from '@robis/web/lib/priority-inbox.ts';

/**
 * Remind me if no one answers, the rules alone: when a reminder is due,
 * what counts as an answer, and how the notice reads and where it leads.
 */

const HOUR = 3_600_000;

describe('when a reminder is due', () => {
  const now = new Date('2026-12-23T15:20:00Z');

  test('in an hour and in three hours count from now', () => {
    expect(answerReminderDueAt('hour', now, 'UTC').getTime()).toBe(now.getTime() + HOUR);
    expect(answerReminderDueAt('three_hours', now, 'Europe/London').getTime()).toBe(
      now.getTime() + 3 * HOUR,
    );
  });

  test('tomorrow is 9:00 the next day on the reader’s own clock', () => {
    expect(answerReminderDueAt('tomorrow', now, 'UTC').toISOString()).toBe(
      '2026-12-24T09:00:00.000Z',
    );
    // Kolkata is 5:30 ahead: 20:50 there now, 9:00 there tomorrow.
    expect(answerReminderDueAt('tomorrow', now, 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-24T03:30:00.000Z',
    );
    // Los Angeles is 8 behind in December: 7:20 there now, still the 23rd.
    expect(answerReminderDueAt('tomorrow', now, 'America/Los_Angeles').toISOString()).toBe(
      '2026-12-24T17:00:00.000Z',
    );
  });

  test('just after midnight, tomorrow is the next calendar day, not a few hours on', () => {
    const late = new Date('2026-12-23T00:10:00Z');
    expect(answerReminderDueAt('tomorrow', late, 'UTC').toISOString()).toBe(
      '2026-12-24T09:00:00.000Z',
    );
  });

  test('across a change of the clocks, still 9:00 on the wall', () => {
    // London moves to summer time on 29 March 2026.
    const before = new Date('2026-03-28T12:00:00Z');
    expect(answerReminderDueAt('tomorrow', before, 'Europe/London').toISOString()).toBe(
      '2026-03-29T08:00:00.000Z',
    );
  });

  test('every choice has words to offer it by', () => {
    for (const choice of ANSWER_REMINDER_CHOICES) {
      expect(ANSWER_REMINDER_LABELS[choice].length).toBeGreaterThan(0);
    }
  });
});

describe('what counts as an answer', () => {
  const asked: ConversationLine = {
    id: 'm1',
    authorId: 'me',
    createdAt: '2026-12-23T10:00:00Z',
  };
  const line = (extra: Partial<ConversationLine>): ConversationLine => ({
    id: 'm2',
    authorId: 'ana',
    createdAt: '2026-12-23T10:05:00Z',
    replyToId: null,
    ...extra,
  });

  test('a later message by someone else answers it', () => {
    expect(answersMessage(asked, line({}))).toBe(true);
  });

  test('the author’s own follow-ups never do', () => {
    expect(answersMessage(asked, line({ authorId: 'me' }))).toBe(false);
    expect(answersMessage(asked, line({ authorId: 'me', replyToId: 'm1' }))).toBe(false);
  });

  test('an earlier message by someone else does not, unless it quotes it', () => {
    const earlier = line({ createdAt: '2026-12-23T09:00:00Z' });
    expect(answersMessage(asked, earlier)).toBe(false);
    expect(answersMessage(asked, { ...earlier, replyToId: 'm1' })).toBe(true);
  });

  test('the message itself is not its own answer', () => {
    expect(answersMessage(asked, { ...asked, authorId: 'ana' })).toBe(false);
  });

  test('a conversation is answered once any line answers it', () => {
    expect(isAnswered(asked, [])).toBe(false);
    expect(isAnswered(asked, [line({ authorId: 'me' })])).toBe(false);
    expect(isAnswered(asked, [line({ authorId: 'me' }), line({ id: 'm3' })])).toBe(true);
  });
});

describe('the notice', () => {
  const base = { kind: 'no_answer', workspaceId: 'w1', actorName: null };

  test('a room’s says the room, and leads to the message', () => {
    const item = { ...base, payload: { channelId: 'c1', messageId: 'm1', title: '#design' } };
    expect(noAnswerSentence(item)).toBe('No one has answered your message in #design yet');
    expect(describeNotification(item)).toMatchObject({ actor: 'No one', subject: '#design' });
    expect(notificationHref(item)).toBe('/workspaces/w1?channel=c1#message-m1');
  });

  test('a direct one names who it went to, and leads to the message in the conversation', () => {
    const item = { ...base, payload: { conversationId: 'd1', messageId: 'm1', title: 'Ana' } };
    expect(noAnswerSentence(item)).toBe('No one has answered your message to Ana yet');
    expect(notificationHref(item)).toBe('/workspaces/w1/direct?c=d1#message-m1');
  });

  test('a direct message notice without a message still opens the conversation alone', () => {
    const item = { ...base, kind: 'direct_message', payload: { conversationId: 'd1' } };
    expect(notificationHref(item)).toBe('/workspaces/w1/direct?c=d1');
  });

  test('is in Priority, as any reminder you asked for', () => {
    const why = whyPriority(
      {
        id: 'n1',
        kind: 'no_answer',
        readAt: null,
        createdAt: '2026-12-23T12:00:00Z',
        payload: {},
      },
      '2026-12-23',
    );
    expect(why).toMatchObject({ reason: 'reminder', label: 'You asked to be reminded' });
  });
});
