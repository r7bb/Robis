import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  MY_RISK_REVIEWS_SHOWN,
  RISK_SCALE_MAX,
  RISK_SCALE_MIN,
  RISK_STANDING,
  RISK_STATUSES,
  RISK_TEXT_MAX,
  RISK_TITLE_MAX,
  RISKS_LIST_MAX,
} from '../risks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The risk register: each risk keyed `RISK-3` per workspace, rated for
 * likelihood and impact from 1 to 5, with an owner, what is done about it
 * and a day to look at it again. Read by anyone who reads the workspace,
 * guests and agents included; added and changed by members, admins and
 * owners, never by a guest or an agent. Ids in paths stay plain strings:
 * one that is not here is a 404.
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

/** A rating from 1 to 5. */
const rating = (what: string) =>
  z
    .number()
    .int(`Rate the ${what} as a whole number`)
    .min(RISK_SCALE_MIN, `Rate the ${what} from ${RISK_SCALE_MIN} to ${RISK_SCALE_MAX}`)
    .max(RISK_SCALE_MAX, `Rate the ${what} from ${RISK_SCALE_MIN} to ${RISK_SCALE_MAX}`);

const fields = {
  title: line(RISK_TITLE_MAX, 'Name the risk'),
  description: prose(RISK_TEXT_MAX),
  likelihood: rating('likelihood'),
  impact: rating('impact'),
  /** A person in the workspace today, or null for nobody. */
  ownerId: uuid.nullable(),
  mitigation: prose(RISK_TEXT_MAX),
  status: z.enum(RISK_STATUSES),
  /** The day to look at it again, or null for none. */
  reviewOn: dueDateSchema.nullable(),
};

const riskShape = z.object({
  id: uuid,
  number: z.number().int().positive(),
  key: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  likelihood: z.number().int(),
  impact: z.number().int(),
  /** Likelihood times impact, 1 to 25. */
  score: z.number().int(),
  ownerId: uuid.nullable(),
  /** The owner's name; null when nobody owns it. */
  ownerName: z.string().nullable(),
  mitigation: z.string().nullable(),
  status: z.enum(RISK_STATUSES),
  reviewOn: z.string().nullable(),
  createdById: uuid.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** When it was closed; null while it stands. */
  closedAt: timestamp.nullable(),
});

const riskParams = workspaceParams.extend({ riskId: z.string() });

/** A risk of yours to look at again, for Your day. */
const riskToReview = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  workspaceId: uuid,
  workspaceName: z.string(),
  reviewOn: z.string(),
  status: z.enum(RISK_STATUSES),
});

export const riskContracts = {
  'risks.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/risks',
    summary: `A workspace’s risks, the highest score (likelihood times impact) first, then the soonest review day, at most ${RISKS_LIST_MAX}. Filtered by status (\`${RISK_STANDING}\` is every status but closed) and owner.`,
    params: workspaceParams,
    query: z.object({
      status: z.enum([...RISK_STATUSES, RISK_STANDING]).optional(),
      ownerId: uuid.optional(),
    }),
    response: z.object({ risks: z.array(riskShape) }),
  }),
  'risks.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/risks/:riskId',
    summary: 'One risk, with its owner, what is done about it and its review day.',
    params: riskParams,
    response: z.object({ risk: riskShape }),
  }),
  'risks.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/risks',
    summary:
      'Add a risk to the register: a title, its likelihood and impact from 1 to 5, and if wanted a description, an owner (a person in the workspace), what is done about it, a status (open unless said) and a day to review it. For members, admins and owners; an owner other than you is told.',
    params: workspaceParams,
    body: z
      .object({
        ...fields,
        description: fields.description.optional(),
        ownerId: fields.ownerId.optional(),
        mitigation: fields.mitigation.optional(),
        status: fields.status.optional(),
        reviewOn: fields.reviewOn.optional(),
      })
      .strict(),
    status: 201,
    response: z.object({ risk: riskShape }),
  }),
  'risks.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/risks/:riskId',
    summary:
      'Change a risk: any of its fields. Closing it records when; opening it again clears that. A new owner other than you is told.',
    params: riskParams,
    body: z
      .object(fields)
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ risk: riskShape }),
  }),
  'risks.reviewsMine': contract({
    method: 'GET',
    path: '/me/risk-reviews',
    summary: `Risks you own whose review day is on or before your day and that are not closed, in every workspace you are in, the longest waiting first, at most ${MY_RISK_REVIEWS_SHOWN}. An agent has none.`,
    // The day comes from the browser, which knows where its day begins.
    query: z.object({ on: dueDateSchema }),
    response: z.object({ risks: z.array(riskToReview) }),
  }),
} as const;
