import { z } from 'zod';
import {
  CHECKIN_ANSWERS,
  CHECKIN_BLOCKED_MAX,
  CHECKIN_DID_MAX,
  CHECKIN_EVERY_WEEKS_MAX,
  CHECKIN_EVERY_WEEKS_MIN,
  CHECKIN_NOTE_MAX,
  CHECKIN_RATINGS_MAX,
  CHECKIN_VERDICTS,
} from '../checkins.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Team check ins (Milestone D): the workspace's schedule, the round open
 * now with your own answer to it, your answer sent, and your own results.
 * Ratings about you are only ever read here as counts with notes, from
 * three ratings, never who gave which.
 */

const day = z.iso.date();
const answer = z.enum(CHECKIN_ANSWERS);
const counts = z.object({
  yes: z.number().int(),
  partly: z.number().int(),
  no: z.number().int(),
});

const settings = z.object({
  /** Null while check ins are off. */
  everyWeeks: z.number().int().nullable(),
  /** 0 Sunday to 6 Saturday. */
  weekday: z.number().int().min(0).max(6),
  timeZone: z.string(),
  /** The day the next round opens, on the workspace's clock; null while off. */
  nextOpensOn: day.nullable(),
});

const round = z.object({
  id: uuid,
  opensOn: day,
  opensAt: timestamp,
  closesAt: timestamp,
});

/** One teammate's rating in your own answer. */
const rating = z.object({
  rateeId: uuid,
  answer,
  note: z.string().max(CHECKIN_NOTE_MAX).nullable(),
});

const myAnswer = z.object({
  did: z.string(),
  blockedBy: z.string(),
  ratings: z.array(rating),
  /** Your answer to the same question about yourself; never one of the ratings. */
  selfAnswer: answer.nullable(),
  submittedAt: timestamp,
  updatedAt: timestamp,
});

const result = z.discriminatedUnion('state', [
  /** Nobody rated you in that round. */
  z.object({ state: z.literal('none') }),
  /** One or two teammates did: only that they answered is said. */
  z.object({ state: z.literal('few') }),
  z.object({
    state: z.literal('shown'),
    counts,
    /** In order of answer and then of words, never of who wrote them or when. */
    notes: z.array(z.object({ answer, note: z.string() })),
  }),
]);

export const checkinContracts = {
  'checkins.settings': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/checkins/settings',
    summary:
      "The workspace's check in schedule: how many weeks apart, which weekday, on which clock, and when the next round opens. Admins only.",
    params: workspaceParams,
    response: z.object({ settings }),
  }),
  'checkins.setSettings': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/checkins/settings',
    summary:
      'Turn check ins on (every N weeks, on a weekday, on a named time zone) or off (everyWeeks null), admins only. Off closes a round that is open; answers already given are kept.',
    params: workspaceParams,
    body: z.object({
      everyWeeks: z
        .number()
        .int()
        .min(CHECKIN_EVERY_WEEKS_MIN)
        .max(CHECKIN_EVERY_WEEKS_MAX)
        .nullable(),
      weekday: z.number().int().min(0).max(6),
      timeZone: z.string().min(1).max(64),
    }),
    response: z.object({ settings }),
  }),
  'checkins.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/checkins',
    summary:
      'The check in round open now, if any, with your own answer to it, and the first day of the stretch it covers (to fill in what you did from your contribution record). Members only.',
    params: workspaceParams,
    response: z.object({
      on: z.boolean(),
      round: round.nullable(),
      answer: myAnswer.nullable(),
      /** The first day the round looks back to: the round before it opened, or as many weeks back. */
      coversFrom: day.nullable(),
      nextOpensOn: day.nullable(),
      /** The moment the next round opens (nine on the workspace's clock), for the reader's own; null while off. */
      nextOpensAt: timestamp.nullable(),
      /** Whether you have done the rater practice in this workspace. */
      practised: z.boolean(),
    }),
  }),
  'checkins.answer': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/checkins/:roundId/answer',
    summary:
      'Answer the open round, or change your answer while it is open: what you did, what got in your way, for each teammate yes, partly or no with an optional note, and the same question about yourself (kept apart from the ratings: a value sets it, null clears it, and left out it stays as stored, so an older client or an answer queued offline never wipes it). Members only; send an Idempotency-Key so a retry lands once.',
    params: workspaceParams.extend({ roundId: z.string() }),
    body: z.object({
      did: z.string().max(CHECKIN_DID_MAX),
      blockedBy: z.string().max(CHECKIN_BLOCKED_MAX),
      ratings: z.array(rating).max(CHECKIN_RATINGS_MAX),
      /** A value sets it, null clears it; left out, what is stored is kept. */
      selfAnswer: answer.nullable().optional(),
    }),
    response: z.object({ answer: myAnswer }),
  }),
  'checkins.results': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/checkins/results',
    summary:
      "Your own results from the last round that is over: counts of yes, partly and no with the notes, never who gave which, and only from three ratings; how the counts moved since the round before; and your own answer about yourself, with how your teammates' answers compare once their counts are shown. Ratings are readable only here, and only one's own.",
    params: workspaceParams,
    response: z.object({
      round: z.object({ id: uuid, opensOn: day }).nullable(),
      result: result.nullable(),
      previous: z.object({ opensOn: day }).nullable(),
      /** Each count now less the count then; null unless both rounds showed counts. */
      moved: counts.nullable(),
      /**
       * Your own answer in that round, and whether teammates rated you
       * higher, lower or about the same (the middle of their answers on the
       * scale no, partly, yes); the verdict only when counts are shown.
       * Null with no round over.
       */
      self: z
        .object({ answer: answer.nullable(), verdict: z.enum(CHECKIN_VERDICTS).nullable() })
        .nullable(),
    }),
  }),
  'checkins.practised': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/checkins/practice',
    summary:
      'Say you finished the rater practice (three made-up teammates) in this workspace. Only that it was done is kept, never the practice answers. Members only; doing it again is fine.',
    params: workspaceParams,
    body: z.object({}),
    response: z.object({ practised: z.literal(true) }),
  }),
  'checkins.clear': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/checkins/answers',
    summary:
      "Delete every check in answer and rating in the workspace; the rounds stay, so one open now still takes answers. The workspace's owners only; it cannot be undone.",
    params: workspaceParams,
    response: z.object({ answers: z.number().int(), ratings: z.number().int() }),
  }),
} as const;
