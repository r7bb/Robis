import { z } from 'zod';
import { DUES_MARKS, DUES_NAME_MAX, DUES_NOTE_MAX } from '../dues.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { amountMinor, currency } from './reimbursements.ts';

/**
 * The dues record (organization mode): dues periods, and for each member
 * of the workspace a mark of paid or waived, or none yet. A record only:
 * no money moves through Robis. Every route needs `reimbursement:file`
 * (members and up, never a guest or an agent). The owners and admins and
 * whoever holds the paying seat today keep the record; everyone else reads
 * only their own line. Ids in paths stay plain strings: one that is not
 * here is a 404.
 */

/** A period's name, trimmed and without hidden marks; one that is nothing but those is blank. */
const periodName = z
  .string()
  .trim()
  .min(1, 'Name the period')
  .max(DUES_NAME_MAX, `Keep it to ${DUES_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the period'));

/** A keeper's note as written, without hidden marks: trimmed, and blank means none. */
const note = z
  .string()
  .trim()
  .max(DUES_NOTE_MAX, `Keep it to ${DUES_NOTE_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

const status = z.enum(DUES_MARKS);

/** A person as the record shows them; `name` is null once their account has gone. */
const person = z.object({ id: uuid.nullable(), name: z.string().nullable() });

/** How the roster stands, of the people on it today. */
const counts = z.object({
  paid: z.number().int(),
  waived: z.number().int(),
  unmarked: z.number().int(),
});

const period = z.object({
  id: uuid,
  name: z.string(),
  amountMinor: z.number().int(),
  currency,
  dueOn: z.string().nullable(),
  archivedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** The reader's own mark for it; null when it is not marked yet. */
  mine: z.object({ status, note: z.string().nullable(), markedAt: timestamp }).nullable(),
  /** For whoever keeps the record: how the roster stands. Null for everyone else. */
  counts: counts.nullable(),
});

/** One member on a period's roster, with their mark, if any, and who made it when. */
const line = z.object({
  member: z.object({ id: uuid, name: z.string(), username: z.string() }),
  mark: z
    .object({
      status,
      note: z.string().nullable(),
      markedBy: person.nullable(),
      markedAt: timestamp,
    })
    .nullable(),
});

const periodParams = workspaceParams.extend({ periodId: z.string() });
const markParams = periodParams.extend({ memberId: z.string() });

export const duesContracts = {
  'dues.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/dues',
    summary:
      'The dues periods, those in use first and newest first, each with your own mark. Whoever keeps the record also gets how each roster stands.',
    params: workspaceParams,
    response: z.object({
      periods: z.array(period),
      /** Whether the reader keeps the record: an owner or admin, or the paying seat’s holder today. */
      mayKeep: z.boolean(),
      /** The paying seat, whose holder keeps the record too; null when none is set. */
      payingSeat: z.object({ name: z.string() }).nullable(),
    }),
  }),
  'dues.roster': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/dues/:periodId',
    summary:
      'One period’s roster, for whoever keeps the record: every member of the workspace today (members and up, people only) by name, with their mark and who made it when.',
    params: periodParams,
    response: z.object({ period, roster: z.array(line) }),
  }),
  'dues.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/dues',
    summary:
      'Add a dues period: its name, the amount each member owes in cents in one of the allowed currencies, and if wanted the day it is due.',
    params: workspaceParams,
    body: z.object({ name: periodName, amountMinor, currency, dueOn: dueDateSchema.nullable() }),
    status: 201,
    response: z.object({ period }),
  }),
  'dues.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/dues/:periodId',
    summary:
      'Change a period’s name, amount, currency or due day; an archived period stays as it was.',
    params: periodParams,
    body: z
      .object({ name: periodName, amountMinor, currency, dueOn: dueDateSchema.nullable() })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ period }),
  }),
  'dues.archive': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/dues/:periodId/archive',
    summary: 'Archive a period once it is over: it is kept, read only, with every mark.',
    params: periodParams,
    response: z.object({ period }),
  }),
  'dues.mark': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/dues/:periodId/marks/:memberId',
    summary:
      'Mark a member paid or waived for a period, with a short note if wanted; marking again changes it. A record only: no money moves through Robis.',
    params: markParams,
    body: z.object({ status, note: note.optional() }),
    response: z.object({ line }),
  }),
  'dues.unmark': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/dues/:periodId/marks/:memberId',
    summary: 'Undo a member’s mark for a period, so it reads as not marked yet.',
    params: markParams,
    status: 204,
    response: null,
  }),
};
