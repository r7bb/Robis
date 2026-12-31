import { z } from 'zod';
import {
  COMMITTEE_MEMBERS_MAX,
  COMMITTEE_NAME_MAX,
  COMMITTEE_PURPOSE_MAX,
  COMMITTEES_MAX,
} from '../committees.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The register of board committees (organization mode): kept by owners
 * and admins (`seat:manage`), read by every member (`reimbursement:file`),
 * never a guest or an agent. A chair and members are people on the roster
 * here; terms of reference are a published document of this workspace,
 * shown to each reader only while they may open it. Ids in paths stay
 * plain strings: one that is not here is a 404.
 */

const committeeParams = workspaceParams.extend({ committeeId: z.string() });

/** One line of text, trimmed, spaces folded and without hidden marks. */
const oneLine = (text: string) => withoutHiddenMarks(text).replace(/\s+/g, ' ').trim();

const name = z
  .string()
  .trim()
  .min(1, 'Name the committee')
  .max(COMMITTEE_NAME_MAX, `Keep it to ${COMMITTEE_NAME_MAX} characters`)
  .transform(oneLine)
  .pipe(z.string().min(1, 'Name the committee'));

/** A purpose in a few lines, or null: blank reads as none. */
const purpose = z
  .string()
  .max(COMMITTEE_PURPOSE_MAX, `Keep it to ${COMMITTEE_PURPOSE_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

/** The people on it, each once, in the order given. */
const memberIds = z
  .array(uuid)
  .max(COMMITTEE_MEMBERS_MAX, `A committee holds at most ${COMMITTEE_MEMBERS_MAX} members`)
  .transform((ids) => [...new Set(ids)]);

const fields = {
  name,
  purpose,
  /** A person on the roster here, or null for no chair yet. */
  chairId: uuid.nullable(),
  /** People on the roster here. */
  memberIds,
  /** A published document of this workspace you may open, or null. */
  termsDocumentId: uuid.nullable(),
  /** The day its terms of reference are next looked at, or null. */
  termsReviewOn: dueDateSchema.nullable(),
};

const person = z.object({ userId: uuid, name: z.string() });

const committee = z.object({
  id: uuid,
  name: z.string(),
  purpose: z.string().nullable(),
  /** Its chair while they are on the roster here, or null. */
  chair: person.nullable(),
  /** Its members on the roster here, by name. */
  members: z.array(person),
  /** Its terms of reference, only while you may open the document. */
  termsDocument: z.object({ id: uuid, title: z.string() }).nullable(),
  termsReviewOn: z.string().nullable(),
  /** The review day has come. */
  reviewDue: z.boolean(),
  /** Whether you sit on it, as chair or member. */
  mine: z.boolean(),
  /**
   * Its next meeting still to come (or under way), at its next start; null
   * when none is planned or you may not read meetings.
   */
  nextMeeting: z.object({ id: uuid, title: z.string(), startsAt: timestamp }).nullable(),
  /** How many of its meetings have begun, a weekly one counted once; called-off ones left out. */
  heldCount: z.number().int(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const committeeContracts = {
  'committees.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/committees',
    summary:
      'The register of board committees, in the order added, each with its chair and members, its next meeting and how many it has held.',
    params: workspaceParams,
    response: z.object({
      committees: z.array(committee),
      /** The day the register was read on, as the server counts it. */
      today: z.string(),
      /** Whether you may add, change and remove committees (owners and admins). */
      canManage: z.boolean(),
    }),
  }),
  'committees.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/committees',
    summary: `Add a committee to the register, at most ${COMMITTEES_MAX}, one name once whatever its case.`,
    params: workspaceParams,
    body: z.object({
      name: fields.name,
      purpose: fields.purpose.optional(),
      chairId: fields.chairId.optional(),
      memberIds: fields.memberIds.optional(),
      termsDocumentId: fields.termsDocumentId.optional(),
      termsReviewOn: fields.termsReviewOn.optional(),
    }),
    status: 201,
    response: z.object({ committee }),
  }),
  'committees.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/committees/:committeeId',
    summary:
      'Change a committee: its name, purpose, chair, terms of reference or review day, or set its members.',
    params: committeeParams,
    body: z
      .object(fields)
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ committee }),
  }),
  'committees.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/committees/:committeeId',
    summary: 'Take a committee off the register, its membership with it.',
    params: committeeParams,
    response: null,
  }),
} as const;
