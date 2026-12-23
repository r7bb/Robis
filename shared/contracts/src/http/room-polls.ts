import { z } from 'zod';
import {
  ROOM_POLL_OPTION_MAX_LENGTH,
  ROOM_POLL_OPTIONS_MAX,
  ROOM_POLL_QUESTION_MAX_LENGTH,
  roomPollOptionsProblem,
} from '../room-polls.ts';
import { messageBodySchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Polls in chat rooms: a question posted as a message, with two to ten
 * answers, one pick each or more where the poll allows it, open until its
 * creator closes it or its closing time comes. Rooms are open to every
 * member, so who chose what is shown to everyone in the room.
 */

/** One answer, with how many chose it and the first few of them, by id. */
const optionWire = z.object({
  id: uuid,
  label: z.string(),
  votes: z.number().int().nonnegative(),
  /** Who chose it, by id, the earliest first; at most ROOM_POLL_VOTERS_SHOWN. */
  voterIds: z.array(uuid),
  /** Whether one of the picks is yours. */
  mine: z.boolean(),
});

/** A poll as everyone in its room sees it. */
export const roomPollWire = z.object({
  /** Whether more than one answer may be picked. */
  multiple: z.boolean(),
  /** When it closes by itself, or null for when its creator closes it. */
  closesAt: timestamp.nullable(),
  /** When its creator closed it early, or null. */
  closedAt: timestamp.nullable(),
  /** Closed either way, as of the answer. */
  closed: z.boolean(),
  /** How many people voted, however many answers each picked. */
  voters: z.number().int().nonnegative(),
  options: z.array(optionWire),
});

/** An answer as written: trimmed, without control characters. */
const answer = z
  .string()
  .trim()
  .min(1)
  .max(ROOM_POLL_OPTION_MAX_LENGTH)
  .refine(
    // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point.
    (value) => !/[\u0000-\u001F\u007F]/.test(value),
    { message: 'Remove the control characters from the answer' },
  );

const createBody = z.object({
  question: messageBodySchema.max(ROOM_POLL_QUESTION_MAX_LENGTH),
  options: z
    .array(answer)
    .max(ROOM_POLL_OPTIONS_MAX)
    .superRefine((options, context) => {
      const problem = roomPollOptionsProblem(options);
      if (problem) context.addIssue({ code: 'custom', message: problem });
    }),
  multiple: z.boolean().default(false),
  /** When it closes by itself: at least a minute ahead, at most 30 days. Null for never. */
  closesAt: z.iso.datetime({ offset: true }).nullable().default(null),
});

const channelParams = workspaceParams.extend({ channelId: z.string() });
const messageParams = workspaceParams.extend({ messageId: z.string() });
const pollResponse = z.object({ poll: roomPollWire });

export const roomPollContracts = {
  'roomPolls.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/channels/:channelId/polls',
    summary:
      'Start a poll in a room: a question with two to ten answers, posted as a message. One pick each unless more are allowed; closes at a time if one is given, otherwise when you close it.',
    params: channelParams,
    body: createBody,
    status: 201,
    response: z.object({
      message: z.object({ id: uuid, channelId: uuid, body: z.string(), createdAt: timestamp }),
      poll: roomPollWire,
    }),
  }),
  'roomPolls.vote': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/messages/:messageId/poll/vote',
    summary:
      'Set your picks in a room poll while it is open: they replace any you had; none takes your vote back.',
    params: messageParams,
    body: z.object({ optionIds: z.array(uuid).max(ROOM_POLL_OPTIONS_MAX) }),
    response: pollResponse,
  }),
  'roomPolls.close': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/messages/:messageId/poll/close',
    summary: 'Close a poll you started, before its time; votes then stay as they are.',
    params: messageParams,
    response: pollResponse,
  }),
} as const;
