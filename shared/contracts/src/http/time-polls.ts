import { z } from 'zod';
import { MEETING_MAX_MINUTES, MEETING_MIN_MINUTES } from '../limits.ts';
import { timeZoneSchema, uuid } from '../schemas.ts';
import {
  TIME_POLL_ANSWERS,
  TIME_POLL_CLOSED_KEPT_DAYS,
  TIME_POLL_NOTE_MAX,
  TIME_POLL_OPTIONS_MAX,
  TIME_POLL_OPTIONS_MIN,
  TIME_POLL_PEOPLE_MAX,
  TIME_POLL_TITLE_MAX,
} from '../time-polls.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * "Find a time" polls, in every workspace: someone who may schedule a
 * meeting offers candidate times; the people asked say Yes, If need be or
 * No to each; the maker or an admin picks one and it becomes a meeting with
 * the poll's people asked to it. Only the people asked see a poll. Ids in
 * paths stay plain strings: one that is not here is a 404.
 */

const pollParams = workspaceParams.extend({ pollId: z.string() });

const answer = z.enum(TIME_POLL_ANSWERS);

const option = z.object({
  id: uuid,
  startsAt: timestamp,
  /** How many of the people asked, in the workspace today, said each. */
  yes: z.number().int(),
  maybe: z.number().int(),
  no: z.number().int(),
});

const timePoll = z.object({
  id: uuid,
  title: z.string(),
  note: z.string().nullable(),
  durationMinutes: z.number().int(),
  /** The maker's zone, which the meeting made from it keeps. */
  timeZone: z.string(),
  createdAt: timestamp,
  /** Null once the maker's account has gone. */
  createdByName: z.string().nullable(),
  closedAt: timestamp.nullable(),
  /** The meeting scheduled from it; null while open, or closed without one. */
  meetingId: uuid.nullable(),
  /** Soonest first. */
  options: z.array(option),
  /** The people asked who are in the workspace today, and whether each has answered any time. */
  people: z.array(z.object({ id: uuid, name: z.string(), answered: z.boolean() })),
  /** Your own answers, where you gave one. */
  myAnswers: z.array(z.object({ optionId: uuid, answer })),
  /** Whether you are asked, and so may answer. */
  asked: z.boolean(),
  /** Whether you may schedule, close or delete it: its maker or an admin. */
  canClose: z.boolean(),
});

const pollAnswer = z.object({ poll: timePoll });

export const timePollContracts = {
  'timePolls.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/time-polls',
    summary: `The polls you are asked to: every open one, and those closed in the last ${TIME_POLL_CLOSED_KEPT_DAYS} days; open ones first, newest first.`,
    params: workspaceParams,
    response: z.object({ polls: z.array(timePoll) }),
  }),
  'timePolls.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/time-polls',
    summary: `Offer ${TIME_POLL_OPTIONS_MIN} to ${TIME_POLL_OPTIONS_MAX} candidate times for a meeting, each still to come and named once, to people in the workspace (at most ${TIME_POLL_PEOPLE_MAX}). For whoever may schedule a meeting; its maker is always asked. The people asked are told.`,
    params: workspaceParams,
    body: z.object({
      title: z.string().trim().min(1).max(TIME_POLL_TITLE_MAX),
      note: z.string().trim().max(TIME_POLL_NOTE_MAX).nullable().optional(),
      durationMinutes: z.coerce.number().int().min(MEETING_MIN_MINUTES).max(MEETING_MAX_MINUTES),
      timeZone: timeZoneSchema,
      options: z
        .array(z.coerce.date())
        .min(TIME_POLL_OPTIONS_MIN, `Offer at least ${TIME_POLL_OPTIONS_MIN} times`)
        .max(TIME_POLL_OPTIONS_MAX, `Offer at most ${TIME_POLL_OPTIONS_MAX} times`)
        .refine(
          (times) => new Set(times.map((time) => time.getTime())).size === times.length,
          'Offer each time once',
        ),
      peopleIds: z.array(uuid).max(TIME_POLL_PEOPLE_MAX),
    }),
    status: 201,
    response: pollAnswer,
  }),
  'timePolls.answer': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/time-polls/:pollId/answers',
    summary:
      'Say Yes, If need be or No to some of an open poll’s times, for yourself; for the people asked, never an agent. A time left out keeps the answer it had.',
    params: pollParams,
    body: z.object({
      answers: z
        .array(z.object({ optionId: uuid, answer }))
        .min(1)
        .max(TIME_POLL_OPTIONS_MAX)
        .refine(
          (given) => new Set(given.map((one) => one.optionId)).size === given.length,
          'Answer each time once',
        ),
    }),
    response: pollAnswer,
  }),
  'timePolls.schedule': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/time-polls/:pollId/schedule',
    summary:
      'Make the meeting at one of an open poll’s times, with its title, note as the agenda, length and zone, and the people asked who are still in the workspace; the poll closes. For its maker or an admin.',
    params: pollParams,
    body: z.object({ optionId: uuid }),
    response: pollAnswer,
  }),
  'timePolls.close': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/time-polls/:pollId/close',
    summary: 'Close an open poll without making a meeting. For its maker or an admin.',
    params: pollParams,
    response: pollAnswer,
  }),
  'timePolls.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/time-polls/:pollId',
    summary:
      'Delete a poll and its answers. For its maker or an admin; a meeting made from it stays.',
    params: pollParams,
    status: 204,
    response: null,
  }),
} as const;
