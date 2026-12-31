import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import {
  MY_SURVEYS_SHOWN,
  SURVEY_ANSWER_MAX,
  SURVEY_AUDIENCES,
  SURVEY_INTRO_MAX,
  SURVEY_MIN_ANSWERS_SHOWN,
  SURVEY_PEOPLE_MAX,
  SURVEY_PROMPT_MAX,
  SURVEY_QUESTION_KINDS,
  SURVEY_QUESTIONS_MAX,
  SURVEY_QUESTIONS_MIN,
  SURVEY_RATING_MAX,
  SURVEY_RATING_MIN,
  SURVEY_STATES,
  SURVEY_TITLE_MAX,
  SURVEYS_LISTED,
} from '../surveys.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Surveys, such as a board's self-evaluation. Owners and admins make one,
 * remind those who have not answered and close it; each member asked
 * answers once, and their answers are kept without their name. Results
 * are totals, shown from three answers. Guests and agents take no part.
 * Ids in paths stay plain strings: one that is not here is a 404.
 */

/** A line of text, trimmed and without hidden marks; nothing but those is blank. */
const line = (max: number, blank: string) =>
  z
    .string()
    .trim()
    .min(1, blank)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, blank));

/** Plain text as written, without hidden marks: trimmed, and blank means none. */
const prose = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

const newQuestion = z
  .object({
    kind: z.enum(SURVEY_QUESTION_KINDS),
    prompt: line(SURVEY_PROMPT_MAX, 'Write the question'),
    required: z.boolean().default(true),
  })
  .strict();

const createBody = z
  .object({
    title: line(SURVEY_TITLE_MAX, 'Name the survey'),
    intro: prose(SURVEY_INTRO_MAX).optional(),
    /** Every member, the holders of voting seats today, or the members named. */
    audience: z.enum(SURVEY_AUDIENCES),
    /** For `chosen` only: members of the workspace today, never guests or agents. */
    userIds: z
      .array(uuid)
      .max(SURVEY_PEOPLE_MAX, `Ask at most ${SURVEY_PEOPLE_MAX} people`)
      .refine((ids) => new Set(ids).size === ids.length, 'Name each person once')
      .default([]),
    /** The last day it is open, a UTC calendar day: today or later. */
    closesOn: dueDateSchema,
    questions: z
      .array(newQuestion)
      .min(SURVEY_QUESTIONS_MIN, 'Ask at least one question')
      .max(SURVEY_QUESTIONS_MAX, `Ask at most ${SURVEY_QUESTIONS_MAX} questions`),
  })
  .strict()
  .refine((body) => (body.audience === 'chosen') === body.userIds.length > 0, {
    message: 'Name the people to ask when, and only when, the survey asks chosen people',
    path: ['userIds'],
  });

/** One answer: a rating for a rating question, words for a written one. */
const oneAnswer = z.union([
  z
    .object({
      questionId: uuid,
      rating: z
        .number()
        .int('Rate it as a whole number')
        .min(SURVEY_RATING_MIN, `Rate it from ${SURVEY_RATING_MIN} to ${SURVEY_RATING_MAX}`)
        .max(SURVEY_RATING_MAX, `Rate it from ${SURVEY_RATING_MIN} to ${SURVEY_RATING_MAX}`),
    })
    .strict(),
  z.object({ questionId: uuid, text: line(SURVEY_ANSWER_MAX, 'Write an answer') }).strict(),
]);

const answerBody = z
  .object({
    answers: z
      .array(oneAnswer)
      .max(SURVEY_QUESTIONS_MAX, `Answer at most ${SURVEY_QUESTIONS_MAX} questions`)
      .refine(
        (list) => new Set(list.map((answer) => answer.questionId)).size === list.length,
        'Answer each question once',
      ),
  })
  .strict();

const question = z.object({
  id: uuid,
  position: z.number().int(),
  kind: z.enum(SURVEY_QUESTION_KINDS),
  prompt: z.string(),
  required: z.boolean(),
});

const ratingTotals = z.object({
  /** How many gave 1, 2, 3, 4 and 5, in that order. */
  counts: z.array(z.number().int()),
  answers: z.number().int(),
  average: z.number().nullable(),
});

const questionResult = z.discriminatedUnion('shown', [
  z.object({
    questionId: uuid,
    kind: z.enum(SURVEY_QUESTION_KINDS),
    answers: z.number().int(),
    shown: z.literal(true),
    /** For a rating question. */
    totals: ratingTotals.optional(),
    /** For a written question: the answers, in a new random order each time. */
    texts: z.array(z.string()).optional(),
  }),
  z.object({
    questionId: uuid,
    kind: z.enum(SURVEY_QUESTION_KINDS),
    answers: z.number().int(),
    shown: z.literal(false),
  }),
]);

const results = z.object({
  /** How many people have sent answers. */
  answered: z.number().int(),
  /** Each question's result; null while fewer than three have answered. */
  questions: z.array(questionResult).nullable(),
});

const me = z.object({
  /** Whether you are asked, and still counted. */
  asked: z.boolean(),
  /** The day you answered, if you have: a day only, never a time. */
  answeredOn: z.string().nullable(),
});

const summary = z.object({
  id: uuid,
  title: z.string(),
  audience: z.enum(SURVEY_AUDIENCES),
  state: z.enum(SURVEY_STATES),
  closesOn: z.string(),
  createdAt: timestamp,
  closedAt: timestamp.nullable(),
  questionCount: z.number().int(),
  me,
  /** For owners and admins: how many of those asked, still here, have answered. Else null. */
  progress: z.object({ answered: z.number().int(), total: z.number().int() }).nullable(),
});

const survey = summary.extend({
  intro: z.string().nullable(),
  /** Who made it; null once their account has gone. */
  createdByName: z.string().nullable(),
  questions: z.array(question),
  /** Whether you may remind, close and read results at any time. */
  canManage: z.boolean(),
  /** For owners and admins while it is open: who has not answered yet, by name. Else null. */
  waiting: z.array(z.object({ userId: uuid, name: z.string() })).nullable(),
  /** For owners and admins: when the last reminder went, if one has. */
  lastRemindedAt: timestamp.nullable(),
  /** For owners and admins, and for the people asked once it closed; else null. */
  results: results.nullable(),
});

const surveyAnswer = z.object({ survey });

/** A survey asked of you and not answered, for Your day. */
const toAnswer = z.object({
  surveyId: uuid,
  title: z.string(),
  workspaceId: uuid,
  workspaceName: z.string(),
  closesOn: z.string(),
});

const surveyParams = workspaceParams.extend({ surveyId: z.string() });
const path = '/workspaces/:workspaceId/surveys' as const;

export const surveyContracts = {
  'surveys.list': contract({
    method: 'GET',
    path,
    summary: `A workspace’s surveys, open ones first by closing day, then the latest closed, at most ${SURVEYS_LISTED}. Owners and admins see every survey; a member sees those they are asked. Not for guests or agents.`,
    params: workspaceParams,
    response: z.object({ surveys: z.array(summary), canManage: z.boolean() }),
  }),
  'surveys.get': contract({
    method: 'GET',
    path: `${path}/:surveyId`,
    summary: `One survey, with its questions and whether you have answered. Owners and admins also see how many have answered and who has not; they read the results at any time, and the people asked once it has closed. Results are totals only, and say nothing but how many answered until ${SURVEY_MIN_ANSWERS_SHOWN} have. A survey you are not asked and may not manage is not found.`,
    params: surveyParams,
    response: surveyAnswer,
  }),
  'surveys.create': contract({
    method: 'POST',
    path,
    summary: `Open a survey: a title, an optional introduction, ${SURVEY_QUESTIONS_MIN} to ${SURVEY_QUESTIONS_MAX} questions (each a rating from 1 to 5 or a written answer), who is asked (every member, the holders of voting seats today, or members named) and its closing day, today or later (400 closing_day). Who is asked is fixed now, and each is told. For owners and admins.`,
    params: workspaceParams,
    body: createBody,
    status: 201,
    response: surveyAnswer,
  }),
  'surveys.answer': contract({
    method: 'POST',
    path: `${path}/:surveyId/answers`,
    summary:
      'Send your answers, once (409 already_answered): one per question at most, every required one answered, a rating for a rating question and words for a written one (400 bad_answers). Only for someone asked (an owner or admin not asked gets 403 not_asked; anyone else, not found) while it is open (409 closed). Your answers are kept without your name.',
    params: surveyParams,
    body: answerBody,
    response: surveyAnswer,
  }),
  'surveys.remind': contract({
    method: 'POST',
    path: `${path}/:surveyId/remind`,
    summary:
      'Remind everyone asked who has not answered, by a notification. At most once a day (409 reminded_recently). For owners and admins.',
    params: surveyParams,
    body: z.object({}).strict(),
    response: surveyAnswer,
  }),
  'surveys.close': contract({
    method: 'POST',
    path: `${path}/:surveyId/close`,
    summary:
      'Close the survey before its closing day: nobody more may answer, and the people asked may read the results. For owners and admins.',
    params: surveyParams,
    body: z.object({}).strict(),
    response: surveyAnswer,
  }),
  'surveys.mine': contract({
    method: 'GET',
    path: '/me/surveys',
    summary: `Surveys you are asked and have not answered, still open, in every workspace you are in, the soonest closing first, at most ${MY_SURVEYS_SHOWN}. An agent has none.`,
    response: z.object({ surveys: z.array(toAnswer) }),
  }),
} as const;
