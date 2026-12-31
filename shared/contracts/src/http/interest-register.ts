import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  INTEREST_DESCRIPTION_MAX,
  INTEREST_ENTRIES_MAX,
  INTEREST_KINDS,
  INTEREST_SINCE_YEAR_MAX,
  INTEREST_SINCE_YEAR_MIN,
} from '../interest-register.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The register of interests (organization mode): each member's standing
 * list of jobs, directorships, shareholdings, gifts and hospitality, close
 * relationships and anything else that could bear on the group's
 * decisions, and when they last said it was complete. Members and up read
 * it (`reimbursement:file`), never a guest or an agent; each person adds,
 * changes and removes only their own entries. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const entryParams = workspaceParams.extend({ entryId: z.string() });

/** A description as written, trimmed and without hidden marks; nothing but those is blank. */
const description = z
  .string()
  .trim()
  .min(1, 'Describe the interest')
  .max(INTEREST_DESCRIPTION_MAX, `Keep it to ${INTEREST_DESCRIPTION_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Describe the interest'));

/** The day it began, if known: a real day from 1900 on. */
const since = z.iso.date().refine((day) => {
  const year = Number(day.slice(0, 4));
  return year >= INTEREST_SINCE_YEAR_MIN && year <= INTEREST_SINCE_YEAR_MAX;
}, `Pick a day from the year ${INTEREST_SINCE_YEAR_MIN} on`);

const kind = z.enum(INTEREST_KINDS);

const entry = z.object({
  id: uuid,
  kind,
  description: z.string(),
  /** The day it began, or null when not given. */
  since: z.string().nullable(),
  /** When it was added or last changed, to compare with the confirmation. */
  updatedAt: timestamp,
});

const person = z.object({
  userId: uuid,
  name: z.string(),
  entries: z.array(entry),
  /** When they last said their register was complete and up to date, or null. */
  confirmedAt: timestamp.nullable(),
});

export const interestRegisterContracts = {
  'interests.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/interests',
    summary:
      'The register of interests: each member today with an entry or a confirmation, and you always, by name, with their entries and when they last confirmed.',
    params: workspaceParams,
    response: z.object({
      people: z.array(person),
      /** Your own user id, to find your line. */
      mine: uuid,
      /** Whether you are an owner or admin of the workspace; nobody changes another’s entries. */
      canManage: z.boolean(),
    }),
  }),
  'interests.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/interests',
    summary: `Add an entry to your own register: its kind, a description and if wanted the day it began. At most ${INTEREST_ENTRIES_MAX} each.`,
    params: workspaceParams,
    body: z.object({ kind, description, since: since.nullable().optional() }),
    status: 201,
    response: z.object({ entry }),
  }),
  'interests.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/interests/:entryId',
    summary: 'Change one of your own entries: its kind, description or the day it began.',
    params: entryParams,
    body: z
      .object({ kind, description, since: since.nullable() })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ entry }),
  }),
  'interests.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/interests/:entryId',
    summary: 'Remove one of your own entries.',
    params: entryParams,
    response: null,
  }),
  'interests.confirm': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/interests/confirm',
    summary: 'Say your register is complete and up to date as of now.',
    params: workspaceParams,
    response: z.object({ confirmedAt: timestamp }),
  }),
} as const;
