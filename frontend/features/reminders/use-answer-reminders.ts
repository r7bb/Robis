'use client';

import {
  type AnswerReminderChoice,
  type AnswerReminderPlace,
  contracts,
  isTimeZone,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/**
 * Remind me if no one answers: the reader's own reminders waiting in a
 * workspace, read once for every message on the page (each of their own
 * asks the same query), and setting or cancelling one.
 */

const answerRemindersKey = (workspaceId: string) => ['answer-reminders', workspaceId] as const;

/** The browser's zone, for "tomorrow at 9:00"; left out (UTC) when the server would not know it. */
function browserZone(): string | undefined {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isTimeZone(zone) ? zone : undefined;
}

/** Your reminders waiting here; one whose message is answered is not among them. */
function useAnswerReminders(workspaceId: string) {
  return useQuery({
    queryKey: answerRemindersKey(workspaceId),
    queryFn: () => call(contracts['answerReminders.list'], { params: { workspaceId } }),
    // Each of your messages on the page reads it; one request serves them all.
    staleTime: 30_000,
  });
}

/** The reminder waiting on one of your messages, if any. */
export function useAnswerReminder(workspaceId: string, messageId: string) {
  const list = useAnswerReminders(workspaceId);
  return list.data?.reminders.find((reminder) => reminder.messageId === messageId) ?? null;
}

/** Sent, but its "remind me if no one answers" was refused. */
const NO_ANSWER_NOT_SET = 'Sent, but the reminder was not set. Set it from the message instead.';

export type AnswerReminderAsk = {
  place: AnswerReminderPlace;
  messageId: string;
  after: AnswerReminderChoice;
};

/** Set a reminder on a message of yours, in a room or a direct conversation. */
export function useSetAnswerReminder(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ place, messageId, after }: AnswerReminderAsk) => {
      const body = { after, timeZone: browserZone() };
      const params = { workspaceId, messageId };
      return place === 'room'
        ? call(contracts['answerReminders.set'], { params, body })
        : call(contracts['answerReminders.setDirect'], { params, body });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: answerRemindersKey(workspaceId) }),
  });
}

/**
 * For a message box that offers the choice: once a message is sent, its
 * reminder, when one was chosen; and what to say if that was refused.
 */
export function useRemindAfterSend(workspaceId: string, place: AnswerReminderPlace) {
  const set = useSetAnswerReminder(workspaceId);
  return {
    sent: (messageId: string, noAnswer: AnswerReminderChoice | null) => {
      if (noAnswer) set.mutate({ place, messageId, after: noAnswer });
    },
    failure: set.isError ? NO_ANSWER_NOT_SET : null,
  };
}

/** Cancel one of your reminders. */
export function useCancelAnswerReminder(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reminderId: string) =>
      call(contracts['answerReminders.cancel'], { params: { workspaceId, reminderId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: answerRemindersKey(workspaceId) }),
  });
}
