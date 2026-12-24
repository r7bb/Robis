import {
  ROOM_POLL_QUESTION_MAX_LENGTH,
  roomPollClosesProblem,
  roomPollOptionsProblem,
} from '@robis/shared';
import type { InfiniteData } from '@tanstack/react-query';
import { toLocalInputValue } from '../../lib/time.ts';
import type { ChatMessage, MessagePage } from './types.ts';

/**
 * Polls in a room, the parts of the screen that are only rules: when a new
 * poll closes, what is wrong with one as written, who chose an answer in
 * words, and a poll's fresh copy put in place in the room's history. The
 * rules shared with the API (answers, picks, counts) are in @robis/shared.
 */

export type RoomPoll = NonNullable<ChatMessage['poll']>;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** When a new poll closes: never by itself, after a while, or at a time picked. */
export const POLL_CLOSE_CHOICES = [
  { value: 'never', label: 'When I close it', afterMs: null },
  { value: 'hour', label: 'In 1 hour', afterMs: HOUR_MS },
  { value: 'day', label: 'In 1 day', afterMs: DAY_MS },
  { value: 'three_days', label: 'In 3 days', afterMs: 3 * DAY_MS },
  { value: 'week', label: 'In a week', afterMs: 7 * DAY_MS },
  { value: 'at', label: 'At a time I pick', afterMs: null },
] as const;

export type PollCloseChoice = (typeof POLL_CLOSE_CHOICES)[number]['value'];

/**
 * The moment a poll chosen at `now` closes, or null for never; `local` is
 * the picked time, as a `datetime-local` input holds it, for "at a time".
 */
export function pollClosesAt(choice: PollCloseChoice, local: string, now: Date): Date | null {
  if (choice === 'at') {
    const at = local ? new Date(local) : null;
    return at && !Number.isNaN(at.getTime()) ? at : null;
  }
  const afterMs = POLL_CLOSE_CHOICES.find((item) => item.value === choice)?.afterMs ?? null;
  return afterMs === null ? null : new Date(now.getTime() + afterMs);
}

/** The hour of the morning a picked closing time starts at. */
const PICK_START_HOUR = 9;

/**
 * Where "at a time I pick" starts, as a `datetime-local` input holds it: nine
 * the next morning, a time a poll may close, rather than an empty field that
 * reads "mm/dd/yyyy, --:--".
 */
export function pollPickStart(now: Date): string {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, PICK_START_HOUR);
  return toLocalInputValue(next);
}

/** The answers as they will be sent: each trimmed, the empty boxes left out. */
export function filledAnswers(answers: readonly string[]): string[] {
  return answers.map((answer) => answer.trim()).filter((answer) => answer.length > 0);
}

export type PollDraft = {
  question: string;
  answers: readonly string[];
  close: PollCloseChoice;
  /** The picked time, for "at a time I pick". */
  closeAt: string;
};

/** What stops a poll as written from being started, or null when nothing does. */
export function pollDraftProblem(draft: PollDraft, now: Date): string | null {
  const question = draft.question.trim();
  if (!question) return 'Write a question first';
  if (question.length > ROOM_POLL_QUESTION_MAX_LENGTH) {
    return `Keep the question to ${ROOM_POLL_QUESTION_MAX_LENGTH} characters`;
  }
  const answers = roomPollOptionsProblem(filledAnswers(draft.answers));
  if (answers) return answers;
  if (draft.close === 'at') {
    const at = pollClosesAt('at', draft.closeAt, now);
    return at ? roomPollClosesProblem(at, now) : 'Pick when the poll closes';
  }
  return null;
}

/** Faces shown beside an answer before the rest are a count. */
export const POLL_FACES_SHOWN = 3;

/** Who chose an answer, in words: "Ana, Ben and 3 more", from everyone who did. */
export function whoChose(
  voterIds: readonly string[],
  votes: number,
  nameOf: (userId: string) => string,
): string {
  const names = voterIds.slice(0, POLL_FACES_SHOWN).map(nameOf);
  const rest = votes - names.length;
  if (rest > 0) return `${names.join(', ')} and ${rest} more`;
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The room's history with one message's poll replaced by a fresh copy; the rest as it was. */
export function withPoll(
  data: InfiniteData<MessagePage> | undefined,
  messageId: string,
  poll: RoomPoll,
): InfiniteData<MessagePage> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.messages.some((message) => message.id === messageId)
        ? {
            ...page,
            messages: page.messages.map((message) =>
              message.id === messageId ? { ...message, poll } : message,
            ),
          }
        : page,
    ),
  };
}
