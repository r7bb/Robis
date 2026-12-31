import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  MY_RESOLUTIONS_SHOWN,
  RESOLUTION_ANSWERS,
  RESOLUTION_INTEREST_NOTE_MAX,
  RESOLUTION_NOTE_MAX,
  RESOLUTION_OPEN_MAX_DAYS,
  RESOLUTION_RULES,
  RESOLUTION_STATES,
  RESOLUTION_TEXT_MAX,
  RESOLUTIONS_LISTED,
} from '../resolutions.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Written resolutions (organization mode): the voting seats decide a
 * matter without meeting. Everyone in the workspace reads them, with each
 * seat's answer and who gave it; holders of voting seats (members, never
 * a guest or an agent) and owners and admins propose; each seat's holder
 * today answers for it. Where organization mode is off, none of these
 * routes is there (404). Ids in paths stay plain strings: one that is not
 * here is a 404.
 */

const resolutionParams = workspaceParams.extend({ resolutionId: z.string() });

/** Words as written, without hidden marks: trimmed, never blank. */
const words = (max: number, blank: string) =>
  z
    .string()
    .trim()
    .min(1, blank)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, blank));

/** A note as written: trimmed, and blank means none. */
const optionalNote = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

const counts = z.object({
  seats: z.number().int(),
  agree: z.number().int(),
  disagree: z.number().int(),
  abstain: z.number().int(),
  declared: z.number().int(),
  /** Seats that have neither answered nor declared. */
  waiting: z.number().int(),
  /** Agrees it needs to pass. */
  needed: z.number().int(),
});

const fixedSeat = z.object({
  seatId: uuid,
  seatName: z.string(),
  /** Who holds it today, while the resolution is open; null once closed, or held by nobody. */
  holderId: uuid.nullable(),
  holderName: z.string().nullable(),
  answer: z.enum(RESOLUTION_ANSWERS).nullable(),
  declared: z.boolean(),
  declaredNote: z.string().nullable(),
  /** Who answered or declared for the seat, by name ("Deleted user" once their account has gone). */
  answeredByName: z.string().nullable(),
  /** And by id: an interest declared by an earlier holder does not bind the holder today. */
  answeredById: uuid.nullable(),
  answeredAt: timestamp.nullable(),
});

const resolution = z.object({
  id: uuid,
  text: z.string(),
  note: z.string().nullable(),
  rule: z.enum(RESOLUTION_RULES),
  state: z.enum(RESOLUTION_STATES),
  closesAt: timestamp,
  closedAt: timestamp.nullable(),
  createdAt: timestamp,
  proposedBy: z.object({ id: uuid.nullable(), name: z.string().nullable() }),
  /** The decision a passed resolution became. */
  decision: z.object({ id: uuid, key: z.string() }).nullable(),
  counts,
  /** The voting seats fixed when it opened, by name. */
  seats: z.array(fixedSeat),
  /** Of those, the ones you hold today, while it is open: you answer for them. */
  yourSeats: z.array(uuid),
  /** Whether you may withdraw it: its proposer, an owner or an admin, while it is open. */
  canWithdraw: z.boolean(),
});

const one = z.object({ resolution });

/** A resolution waiting on one of your seats, for Your day. */
const waiting = z.object({
  id: uuid,
  workspaceId: uuid,
  workspaceName: z.string(),
  /** Its opening words. */
  excerpt: z.string(),
  closesAt: timestamp,
  seatId: uuid,
  seatName: z.string(),
});

export const resolutionContracts = {
  'resolutions.mine': contract({
    method: 'GET',
    path: '/me/resolutions',
    summary: `Open written resolutions waiting on a seat you hold today, in every workspace in organization mode where you may answer: the seat has neither answered nor declared an interest. Soonest to close first, at most ${MY_RESOLUTIONS_SHOWN}. An agent has none.`,
    response: z.object({ resolutions: z.array(waiting) }),
  }),
  'resolutions.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/resolutions',
    summary: `Every open written resolution, soonest to close first, then the latest closed, ${RESOLUTIONS_LISTED} in all. One whose closing time has passed is settled first.`,
    params: workspaceParams,
    response: z.object({
      resolutions: z.array(resolution),
      /** Whether you may propose one: you hold a voting seat, or you are an owner or admin. */
      canPropose: z.boolean(),
    }),
  }),
  'resolutions.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/resolutions/:resolutionId',
    summary: 'One written resolution, settled first if its closing time has passed.',
    params: resolutionParams,
    response: one,
  }),
  'resolutions.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/resolutions',
    summary: `Propose a written resolution to the voting seats held now, which are fixed on it: by a holder of one, an owner or an admin. It passes when every seat that has not declared an interest agrees (unanimous), or when more than half of all its seats agree (majority), and closes between an hour and ${RESOLUTION_OPEN_MAX_DAYS} days from now. 409 no_voting_seats when nobody holds one; 400 closing_time for a time out of range. The holders are told.`,
    params: workspaceParams,
    body: z.object({
      text: words(RESOLUTION_TEXT_MAX, 'Say what is resolved'),
      note: optionalNote(RESOLUTION_NOTE_MAX).optional(),
      rule: z.enum(RESOLUTION_RULES),
      closesAt: z.coerce.date(),
    }),
    status: 201,
    response: one,
  }),
  'resolutions.answer': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/resolutions/:resolutionId/answers',
    summary: `Answer for a seat fixed on an open resolution that you hold today (Agree, Disagree or Abstain), or change its answer; or declare an interest for it instead, with a note of up to ${RESOLUTION_INTEREST_NOTE_MAX} characters, kept for good and clearing any answer. Settles it at once when the outcome is clear: passed, it becomes a decided decision. 409 declared_interest for a seat that declared, not_open once settled, closed when its closing time has passed (it is settled then).`,
    params: resolutionParams,
    body: z.union([
      // Strict, so a body with both an answer and a declaration matches neither.
      z.object({ seatId: uuid, answer: z.enum(RESOLUTION_ANSWERS) }).strict(),
      z
        .object({
          seatId: uuid,
          declare: z.literal(true),
          note: optionalNote(RESOLUTION_INTEREST_NOTE_MAX).optional(),
        })
        .strict(),
    ]),
    response: one,
  }),
  'resolutions.withdraw': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/resolutions/:resolutionId/withdraw',
    summary:
      'Withdraw an open written resolution: its proposer’s, an owner’s or an admin’s. It is kept, read only.',
    params: resolutionParams,
    response: one,
  }),
} as const;
