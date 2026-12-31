import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { RETRO_SUBJECT_KINDS } from '../retros.ts';
import { uuid } from '../schemas.ts';
import { SEAT_HANDOVER_LETTER_PART_MAX, SEAT_HANDOVER_STATES } from '../seat-handovers.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Handovers between a seat's holders (organization mode, O3). Read by
 * everyone who reads the seat; opened, cancelled and set to make the
 * outgoing holder a guest at the end by admins and owners; ticked, and
 * given a retrospective, by the outgoing or incoming holder or an admin;
 * the letter is the outgoing holder's alone. Agents and observers read
 * and nothing more. Ids in paths stay plain strings: one that is not here
 * is a 404.
 */

const seatParams = workspaceParams.extend({ seatId: z.string() });
const handoverParams = seatParams.extend({ handoverId: z.string() });
const itemParams = handoverParams.extend({ itemId: z.string() });

/** One part of the letter: trimmed, without hidden marks, not blank. */
const letterPart = z
  .string()
  .trim()
  .min(1, 'Write a line or two')
  .max(SEAT_HANDOVER_LETTER_PART_MAX, `Keep it to ${SEAT_HANDOVER_LETTER_PART_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Write a line or two'));

/**
 * A holder on either side: their term, and their name, null once their
 * account has gone; on a seat with a limit, the day their run in a row
 * reaches it and whether this term runs past it.
 */
const side = z.object({
  termId: uuid,
  userId: uuid.nullable(),
  name: z.string().nullable(),
  startsOn: z.string(),
  endsOn: z.string(),
  limitReachedOn: z.string().nullable(),
  pastLimit: z.boolean(),
});

/** A handover in a seat's list. */
export const handoverSummaryShape = z.object({
  id: uuid,
  state: z.enum(SEAT_HANDOVER_STATES),
  opensOn: z.string(),
  closesOn: z.string(),
  fromName: z.string().nullable(),
  toName: z.string().nullable(),
  completedAt: timestamp.nullable(),
});

const handoverDetail = z.object({
  handover: z.object({
    id: uuid,
    seatId: uuid,
    seatName: z.string(),
    state: z.enum(SEAT_HANDOVER_STATES),
    opensOn: z.string(),
    closesOn: z.string(),
    /** Whether the outgoing holder is made a guest when it completes. */
    removeAccess: z.boolean(),
    /** The seat's limit of years in a row one person may hold it, or null for none. */
    limitYears: z.number().int().nullable(),
    createdAt: timestamp,
    completedAt: timestamp.nullable(),
    from: side,
    /** The incoming holder, once the seat has a term after the outgoing one. */
    to: side.nullable(),
    items: z.array(
      z.object({
        id: uuid,
        label: z.string(),
        doneAt: timestamp.nullable(),
        doneByName: z.string().nullable(),
      }),
    ),
    /** The letter to the next holder, when written and the reader may open it. */
    letter: z.object({ id: uuid, title: z.string() }).nullable(),
    letterWritten: z.boolean(),
    /** The look back that runs alongside, when linked and the reader may read its board. */
    retro: z
      .object({ id: uuid, projectName: z.string(), subjectName: z.string(), closed: z.boolean() })
      .nullable(),
  }),
  /** What the reader may do now. */
  may: z.object({
    manage: z.boolean(),
    tick: z.boolean(),
    writeLetter: z.boolean(),
    linkRetro: z.boolean(),
  }),
  /**
   * For whoever may link one, while it is open: cycles and milestones on
   * boards they may read that have no retrospective yet (to start one),
   * and open retrospectives (to link). Empty otherwise.
   */
  retroChoices: z.object({
    start: z.array(
      z.object({
        kind: z.enum(RETRO_SUBJECT_KINDS),
        id: uuid,
        name: z.string(),
        projectName: z.string(),
      }),
    ),
    link: z.array(z.object({ id: uuid, subjectName: z.string(), projectName: z.string() })),
  }),
});

export const seatHandoverContracts = {
  'seatHandovers.open': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers',
    summary:
      'Open a handover from the seat’s current holder by hand. Name the incoming member to start their term the day after (refused with 409 past_term_limit where that carries them past the seat’s limit, unless pastLimit is true); whether the outgoing holder is made a guest at the end is off unless chosen. Robis opens one by itself two weeks before a term ends.',
    params: seatParams,
    body: z.object({
      incomingUserId: uuid.optional(),
      removeAccess: z.boolean().optional(),
      /** Start the incoming term even past the seat's limit of years in a row. */
      pastLimit: z.boolean().optional(),
    }),
    status: 201,
    response: handoverDetail,
  }),
  'seatHandovers.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId',
    summary:
      'One handover: its days, both holders, its checklist, the letter and the retrospective, and what the reader may do.',
    params: handoverParams,
    response: handoverDetail,
  }),
  'seatHandovers.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId',
    summary:
      'Choose whether the outgoing holder is made a guest when an open handover completes. An admin or owner keeps their role either way.',
    params: handoverParams,
    body: z.object({ removeAccess: z.boolean() }),
    response: handoverDetail,
  }),
  'seatHandovers.cancel': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId/cancel',
    summary: 'Cancel an open handover. Robis does not open another for the same term by itself.',
    params: handoverParams,
    response: handoverDetail,
  }),
  'seatHandovers.tick': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId/items/:itemId',
    summary: 'Tick a line of an open handover’s checklist, or untick it.',
    params: itemParams,
    body: z.object({ done: z.boolean() }),
    response: handoverDetail,
  }),
  'seatHandovers.writeLetter': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId/letter',
    summary:
      'The outgoing holder’s letter to the next one: what went well, what to stop, what to watch. It becomes a document owned by the seat, edited like any other from then on.',
    params: handoverParams,
    body: z.object({ wentWell: letterPart, stop: letterPart, watch: letterPart }),
    status: 201,
    response: handoverDetail,
  }),
  'seatHandovers.setRetro': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/seats/:seatId/handovers/:handoverId/retro',
    summary:
      'Link a retrospective to an open handover: one already started, by id, or one started now for a board’s cycle or milestone, with the rules of any retrospective.',
    params: handoverParams,
    body: z
      .object({
        retroId: uuid.optional(),
        subjectKind: z.enum(RETRO_SUBJECT_KINDS).optional(),
        subjectId: uuid.optional(),
      })
      .refine(
        (v) =>
          v.retroId !== undefined
            ? v.subjectKind === undefined && v.subjectId === undefined
            : v.subjectKind !== undefined && v.subjectId !== undefined,
        'Name a retrospective, or a cycle or milestone to start one for',
      ),
    response: handoverDetail,
  }),
} as const;
