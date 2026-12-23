import { z } from 'zod';
import { ANSWER_REMINDER_CHOICES, ANSWER_REMINDER_PLACES } from '../answer-reminders.ts';
import { timeZoneSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Remind me if no one answers: on a chat message of your own, in a room
 * or a direct conversation, you are told in your inbox at the time you
 * chose if nobody else has written there since. An answer first and the
 * reminder quietly goes. Only its author sees it or changes it.
 */

/** A reminder waiting, as its author sees it. */
const answerReminderWire = z.object({
  id: uuid,
  place: z.enum(ANSWER_REMINDER_PLACES),
  messageId: uuid,
  dueAt: timestamp,
});

const setBody = z.object({
  after: z.enum(ANSWER_REMINDER_CHOICES),
  /** Your clock, for "tomorrow at 9:00"; UTC when not given. */
  timeZone: timeZoneSchema.default('UTC'),
});

const messageParams = workspaceParams.extend({ messageId: z.string() });
const setResponse = z.object({ reminder: answerReminderWire });

export const answerReminderContracts = {
  'answerReminders.set': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/messages/:messageId/answer-reminder',
    summary:
      'On a room message of your own: be told in your inbox in an hour, in three, or tomorrow at 9:00 on your clock if nobody else has written in the room since. Setting it again replaces it.',
    params: messageParams,
    body: setBody,
    status: 201,
    response: setResponse,
  }),
  'answerReminders.setDirect': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/answer-reminder',
    summary:
      'The same for a direct message of your own: told if nobody else in the conversation has written since.',
    params: messageParams,
    body: setBody,
    status: 201,
    response: setResponse,
  }),
  'answerReminders.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/answer-reminders',
    summary:
      'Your reminders still waiting in this workspace, soonest first. One whose message has been answered is not listed.',
    params: workspaceParams,
    response: z.object({ reminders: z.array(answerReminderWire) }),
  }),
  'answerReminders.cancel': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/answer-reminders/:reminderId',
    summary: 'Cancel one of your reminders; you are not told.',
    params: workspaceParams.extend({ reminderId: z.string() }),
    response: z.object({ deleted: z.literal(true) }),
  }),
} as const;
