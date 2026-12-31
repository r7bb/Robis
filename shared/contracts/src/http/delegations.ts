import { z } from 'zod';
import {
  DELEGATION_HOLDER_KINDS,
  DELEGATION_HOLDER_STATES,
  DELEGATION_LIMIT_MAX,
  DELEGATION_SOURCE_MAX,
  DELEGATION_STANDINGS,
  DELEGATION_WHAT_MAX,
  DELEGATIONS_MAX,
  MY_DELEGATION_REVIEWS_SHOWN,
} from '../delegations.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The register of delegated authority (organization mode): kept by owners
 * and admins (`seat:manage`), read by every member (`reimbursement:file`),
 * never a guest or an agent. A delegation is to a seat (whoever holds it
 * on the day) or to a named person on the roster; its source is a decision
 * in this workspace's record that everyone may read, or a line of text, or
 * both. Ending one keeps it, marked ended. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const delegationParams = workspaceParams.extend({ delegationId: z.string() });

/** One line of text, trimmed, spaces folded and without hidden marks. */
const oneLine = (text: string) => withoutHiddenMarks(text).replace(/\s+/g, ' ').trim();

const what = z
  .string()
  .trim()
  .min(1, 'Say what is delegated')
  .max(DELEGATION_WHAT_MAX, `Keep it to ${DELEGATION_WHAT_MAX} characters`)
  .transform(oneLine)
  .pipe(z.string().min(1, 'Say what is delegated'));

/** A short line, or null: blank reads as none. */
const optionalLine = (max: number) =>
  z
    .string()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => oneLine(text) || null)
    .nullable();

/** To whom: a seat in use here, or a person on the roster here. */
const to = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('seat'), seatId: uuid }),
  z.object({ kind: z.literal('person'), userId: uuid }),
]);

const fields = {
  what,
  /** Free text, never a sum the app reads: "up to £5,000 a payment". */
  limit: optionalLine(DELEGATION_LIMIT_MAX),
  to,
  /** Whether the holder may pass it on to someone else. */
  mayPassOn: z.boolean(),
  /** A decision in this workspace's record that every member may read, or null. */
  decisionId: uuid.nullable(),
  /** The source in words, as "Board meeting 12 March", or null. */
  sourceText: optionalLine(DELEGATION_SOURCE_MAX),
  startsOn: dueDateSchema,
  /** The last day it is in force, or null for no end set. */
  endsOn: dueDateSchema.nullable(),
  /** The day an owner or admin looks at it again. */
  reviewOn: dueDateSchema,
};

const notBeforeStart = (body: { startsOn?: string; endsOn?: string | null }) =>
  !body.startsOn || !body.endsOn || body.endsOn >= body.startsOn;

const delegation = z.object({
  id: uuid,
  what: z.string(),
  limit: z.string().nullable(),
  mayPassOn: z.boolean(),
  /**
   * To whom it is made and who holds it today: for a seat, its name and
   * its holder on the day, or none while it is empty (`vacant`); for a
   * person, them while they are on the roster, or nobody once they have
   * left (`left`, with no name or id).
   */
  holder: z.object({
    kind: z.enum(DELEGATION_HOLDER_KINDS),
    seatId: uuid.nullable(),
    seatName: z.string().nullable(),
    userId: uuid.nullable(),
    name: z.string().nullable(),
    state: z.enum(DELEGATION_HOLDER_STATES),
  }),
  /** The decision it rests on, while every member may read it. */
  decision: z.object({ id: uuid, key: z.string(), title: z.string() }).nullable(),
  sourceText: z.string().nullable(),
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  reviewOn: z.string(),
  /** The day someone ended it, or null. */
  endedOn: z.string().nullable(),
  /** Where it stands today. */
  standing: z.enum(DELEGATION_STANDINGS),
  /** Its review day has come and it has not ended. */
  reviewDue: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const toReview = z.object({
  id: uuid,
  what: z.string(),
  workspaceId: uuid,
  workspaceName: z.string(),
  reviewOn: z.string(),
});

export const delegationContracts = {
  'delegations.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/delegations',
    summary:
      'The register of delegated authority: in force first, then not yet started, then ended, each with who holds it today.',
    params: workspaceParams,
    response: z.object({
      delegations: z.array(delegation),
      /** The day the register was read on, as the server counts it. */
      today: z.string(),
      /** Whether you may add, change and end delegations (owners and admins). */
      canManage: z.boolean(),
    }),
  }),
  'delegations.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/delegations',
    summary: `Add a delegation to the register, to a seat or a person. At most ${DELEGATIONS_MAX} not yet ended. The person named, or the seat’s holder today, is told.`,
    params: workspaceParams,
    body: z
      .object({
        ...fields,
        limit: fields.limit.optional(),
        mayPassOn: fields.mayPassOn.optional(),
        decisionId: fields.decisionId.optional(),
        sourceText: fields.sourceText.optional(),
        endsOn: fields.endsOn.optional(),
      })
      .refine(notBeforeStart, { message: 'End it on or after its start', path: ['endsOn'] }),
    status: 201,
    response: z.object({ delegation }),
  }),
  'delegations.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/delegations/:delegationId',
    summary:
      'Change a delegation that has not been ended. Made to someone new, they are told; an ended one is kept as it was.',
    params: delegationParams,
    body: z
      .object(fields)
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update')
      .refine(notBeforeStart, { message: 'End it on or after its start', path: ['endsOn'] }),
    response: z.object({ delegation }),
  }),
  'delegations.end': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/delegations/:delegationId/end',
    summary:
      'End a delegation today. It stays in the register, marked ended on the day; one already ended is refused.',
    params: delegationParams,
    response: z.object({ delegation }),
  }),
  'delegations.reviewsMine': contract({
    method: 'GET',
    path: '/me/delegation-reviews',
    summary: `For owners and admins: delegations whose review day is on or before your day and that have not ended, in every workspace where you keep the register, the longest waiting first, at most ${MY_DELEGATION_REVIEWS_SHOWN}. An agent has none.`,
    // The day comes from the browser, which knows where its day begins.
    query: z.object({ on: dueDateSchema }),
    response: z.object({ delegations: z.array(toReview) }),
  }),
} as const;
