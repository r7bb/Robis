import { addDays, instantOf, wallOf } from './calendar.ts';

/**
 * "Remind me if no one answers": the author of a chat message, in a room
 * or a direct conversation, is told at a time they chose if nobody else
 * has written in that conversation since. No React and no database, so
 * the API, the worker and the app share one reading of both rules: when
 * the reminder is due, and what counts as an answer.
 */

/** When to be reminded: in an hour, in three, or tomorrow morning on your own clock. */
export const ANSWER_REMINDER_CHOICES = ['hour', 'three_hours', 'tomorrow'] as const;
export type AnswerReminderChoice = (typeof ANSWER_REMINDER_CHOICES)[number];

/** Where the message is: a room, or a direct conversation. */
export const ANSWER_REMINDER_PLACES = ['room', 'direct'] as const;
export type AnswerReminderPlace = (typeof ANSWER_REMINDER_PLACES)[number];

/** Reminders one person may have waiting in a workspace at once. */
export const ANSWER_REMINDERS_WAITING_MAX = 50;

/** The hour on the reader's clock that "tomorrow" means. */
export const ANSWER_REMINDER_MORNING_HOUR = 9;

const HOUR_MS = 3_600_000;

/** How each choice is offered. */
export const ANSWER_REMINDER_LABELS: Readonly<Record<AnswerReminderChoice, string>> = {
  hour: 'In 1 hour',
  three_hours: 'In 3 hours',
  tomorrow: 'Tomorrow at 9:00',
};

/**
 * The moment a reminder chosen at `now` is due. "Tomorrow" is the next
 * calendar day at 9:00 on the clock in `timeZone` (an IANA name the caller
 * has already checked), whatever the hour now.
 */
export function answerReminderDueAt(
  choice: AnswerReminderChoice,
  now: Date,
  timeZone: string,
): Date {
  if (choice === 'hour') return new Date(now.getTime() + HOUR_MS);
  if (choice === 'three_hours') return new Date(now.getTime() + 3 * HOUR_MS);
  const today = wallOf(now, timeZone);
  const tomorrow = addDays({ ...today, hour: ANSWER_REMINDER_MORNING_HOUR, minute: 0 }, 1);
  return instantOf(tomorrow, timeZone);
}

/** What a line in a conversation needs to say whether it answers a message. */
export type ConversationLine = {
  id: string;
  authorId: string;
  createdAt: Date | string;
  /** The message it quotes, when it is a reply. */
  replyToId?: string | null;
};

const timeOf = (at: Date | string) => new Date(at).getTime();

/**
 * Whether `line` answers `message`: written by someone other than its
 * author, in the same conversation (the caller's to ensure), and either
 * after it or quoting it. The author's own follow-ups never count.
 */
export function answersMessage(message: ConversationLine, line: ConversationLine): boolean {
  if (line.id === message.id || line.authorId === message.authorId) return false;
  return line.replyToId === message.id || timeOf(line.createdAt) > timeOf(message.createdAt);
}

/** Whether any of these lines answers `message`. */
export function isAnswered(message: ConversationLine, lines: readonly ConversationLine[]): boolean {
  return lines.some((line) => answersMessage(message, line));
}
