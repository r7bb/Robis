import { z } from 'zod';
import { DECISION_STATES } from '../decisions.ts';
import { ISSUE_STATUSES } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import {
  SEAT_DESCRIPTION_MAX,
  SEAT_DUTIES_MAX,
  SEAT_NAME_MAX,
  SEAT_OWNED_KINDS,
  SEAT_TERM_MONTHS_MAX,
} from '../seats.ts';
import { SEAT_LIMIT_YEARS_MAX, SEAT_LIMIT_YEARS_MIN } from '../term-limits.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { handoverSummaryShape } from './seat-handovers.ts';

/**
 * Seats and terms (organization mode, O1) and their binders (O2). Everyone
 * in the workspace reads its seats, who holds them and held them, and what
 * each owns that they may read; admins and owners add, change and archive
 * seats and start and end terms (`seat:manage`). Work is given to a seat
 * by whoever may change it. Ids in paths stay plain strings: one that is
 * not here is a 404.
 */

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const seatName = z
  .string()
  .trim()
  .min(1, 'Name the seat')
  .max(SEAT_NAME_MAX, `Keep it to ${SEAT_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the seat'));

/** Plain text as written, without hidden marks: trimmed, and blank means none. */
const prose = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

const termMonths = z.number().int().min(1).max(SEAT_TERM_MONTHS_MAX);

/** The most years in a row one person may hold a seat, or null for no limit. */
const limitYears = z
  .number()
  .int('A whole number of years')
  .min(SEAT_LIMIT_YEARS_MIN, `At least ${SEAT_LIMIT_YEARS_MIN} year`)
  .max(SEAT_LIMIT_YEARS_MAX, `At most ${SEAT_LIMIT_YEARS_MAX} years`)
  .nullable();

/**
 * Where a term held now or still to come stands against its seat's limit:
 * the day its holder's run in a row (back-to-back terms of the same person)
 * reaches it, and whether this term runs on or past that day. Null and
 * false on a seat without a limit, and for a term already over.
 */
const limitFields = {
  limitReachedOn: z.string().nullable(),
  pastLimit: z.boolean(),
};

/** Who holds a seat today, and until when; `name` is null once their account has gone. */
const holder = z.object({
  termId: uuid,
  userId: uuid.nullable(),
  name: z.string().nullable(),
  startsOn: z.string(),
  endsOn: z.string(),
  ...limitFields,
});

const seat = z.object({
  id: uuid,
  name: z.string(),
  description: z.string().nullable(),
  duties: z.string().nullable(),
  /** Whether it votes on motions. */
  voting: z.boolean(),
  /** How long a term usually runs, in months. */
  termMonths: z.number().int(),
  /** The most years in a row one person may hold it, or null for no limit. */
  limitYears: z.number().int().nullable(),
  /** Its place in the list of seats, smallest first; ties go by when it was made. */
  position: z.number().int(),
  /** Its binder: the document of how to do the job, or null if it was deleted. */
  binderDocumentId: uuid.nullable(),
  /** Today's holder, or null for a seat nobody holds today. */
  holder: holder.nullable(),
  /** When it was archived, or null while in use. */
  archivedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** A term, past, present or still to come. */
const term = z.object({
  id: uuid,
  userId: uuid.nullable(),
  /** Its holder's name; null once their account has gone. */
  name: z.string().nullable(),
  startsOn: z.string(),
  endsOn: z.string(),
  state: z.enum(['past', 'current', 'upcoming']),
  ...limitFields,
});

/** What a seat owns, as much as the reader may read (`board-access.ts`), newest first. */
const owns = z.object({
  issues: z.array(
    z.object({ id: uuid, key: z.string(), title: z.string(), status: z.enum(ISSUE_STATUSES) }),
  ),
  decisions: z.array(
    z.object({ id: uuid, key: z.string(), title: z.string(), status: z.enum(DECISION_STATES) }),
  ),
  documents: z.array(z.object({ id: uuid, title: z.string() })),
});

/**
 * The seat that owns an issue, decision or document, as the item's page
 * shows it: its name and who holds it today, so "Treasurer (Dana)".
 */
export const seatOwnerShape = z
  .object({
    id: uuid,
    name: z.string(),
    archived: z.boolean(),
    holderId: uuid.nullable(),
    holderName: z.string().nullable(),
  })
  .nullable()
  .default(null);

const seatParams = workspaceParams.extend({ seatId: z.string() });
const termParams = seatParams.extend({ termId: z.string() });

export const seatContracts = {
  'seats.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/seats',
    summary:
      'The workspace’s seats, those in use first by name, then the archived; each with who holds it today and until when.',
    params: workspaceParams,
    response: z.object({
      seats: z.array(seat),
      /** Whether the reader may add, change and archive seats and their terms. */
      mayManage: z.boolean(),
    }),
  }),
  'seats.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats',
    summary:
      'Add a seat: its name, and if wanted what it is for, its duties, whether it votes, how long a term runs (12 months unless told) and the most years in a row one person may hold it (no limit unless told). Its binder is made with it, from the binder template.',
    params: workspaceParams,
    body: z.object({
      name: seatName,
      description: prose(SEAT_DESCRIPTION_MAX).optional(),
      duties: prose(SEAT_DUTIES_MAX).optional(),
      voting: z.boolean().optional(),
      termMonths: termMonths.optional(),
      limitYears: limitYears.optional(),
    }),
    status: 201,
    response: z.object({ seat }),
  }),
  'seats.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/seats/:seatId',
    summary:
      'One seat: what it is for, its duties, who holds it, its terms past and to come, its binder, its handovers, and what it owns that the reader may read.',
    params: seatParams,
    response: z.object({
      seat,
      terms: z.array(term),
      owns,
      /** Its binder's title, when the reader may open it. */
      binder: z.object({ id: uuid, title: z.string() }).nullable(),
      /** Its handovers between holders (O3), latest first; an open one first of all. */
      handovers: z.array(handoverSummaryShape),
      mayManage: z.boolean(),
    }),
  }),
  'seats.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/seats/:seatId',
    summary:
      'Change a seat’s name, what it is for, its duties, whether it votes, how long a term runs, or its limit of years in a row (null for none); terms already set keep their days.',
    params: seatParams,
    body: z
      .object({
        name: seatName,
        description: prose(SEAT_DESCRIPTION_MAX),
        duties: prose(SEAT_DUTIES_MAX),
        voting: z.boolean(),
        termMonths,
        limitYears,
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ seat }),
  }),
  'seats.archive': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/archive',
    summary:
      'Archive a seat nobody holds now or later: it is kept with its terms and what it owns, and has no holder.',
    params: seatParams,
    response: z.object({ seat }),
  }),
  'seats.move': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/move',
    summary:
      'Move a seat in use one place up or down the list, swapping with the seat in use next to it. Refused with 409 for an archived seat, or one already at that end.',
    params: seatParams,
    body: z.object({ direction: z.enum(['up', 'down']) }),
    response: z.object({ seats: z.array(seat) }),
  }),
  'seats.startTerm': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/terms',
    summary:
      'Give a seat to a member from a day (today unless told) to a day (a usual term on unless told). A term running then ends the day before; one that would overlap otherwise is refused with 409. On a seat with a limit, a term that carries the member’s back-to-back terms on to or past the day the limit is reached is refused with 409 past_term_limit, unless pastLimit is true: Robis records the exception, and whether one is allowed is for the body’s own rules. What the seat owns moves to them with no change to it.',
    params: seatParams,
    body: z
      .object({
        userId: uuid,
        startsOn: dueDateSchema.optional(),
        endsOn: dueDateSchema.optional(),
        /** Record it even past the seat's limit of years in a row. */
        pastLimit: z.boolean().optional(),
      })
      .refine(
        (v) => !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn,
        'A term ends on or after the day it starts',
      ),
    status: 201,
    response: z.object({ seat, term }),
  }),
  'seats.endTerm': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/terms/:termId/end',
    summary:
      'End a term early: on the day given (today unless told), never before it started or after it was to end.',
    params: termParams,
    body: z.object({ endsOn: dueDateSchema.optional() }),
    response: z.object({ seat, term }),
  }),
  'seats.setOwner': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/seat-owner',
    summary:
      'Give an issue, decision or document to a seat, or take it back with null; whoever may change the item may. It is then shown as owned by the seat’s holder, whoever that is.',
    params: workspaceParams,
    body: z.object({
      kind: z.enum(SEAT_OWNED_KINDS),
      id: uuid,
      seatId: uuid.nullable(),
    }),
    response: z.object({ ownerSeat: seatOwnerShape }),
  }),
} as const;
