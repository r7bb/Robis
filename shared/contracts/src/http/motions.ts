import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { CHECK_IN_TYPED_MAX } from '../meeting-check-in.ts';
import { MINUTES_ACTIONS, MINUTES_TEXT_MAX } from '../minutes.ts';
import {
  MOTION_INTEREST_NOTE_MAX,
  MOTION_METHODS,
  MOTION_STATES,
  MOTION_TEXT_MAX,
  MOTION_TOTAL_MAX,
  MOTION_VOTES,
  QUORUM_COUNT_MAX,
} from '../motions.ts';
import { PROXY_INSTRUCTIONS_MAX } from '../proxies.ts';
import { hasControlCharacters, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Motions and votes in a meeting (organization mode, O4). Everyone who may
 * read the meeting reads its motions; holders of voting seats move, second
 * and vote (never a guest, an observer or an agent); the chair (the
 * meeting's organiser, or an admin) marks who is present, opens debate,
 * calls the vote and closes it. Every answer is the meeting's motions as
 * they stand, so a page replaces what it shows. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });
const motionParams = workspaceParams.extend({ motionId: z.string() });

/** A motion's words: trimmed, without hidden marks, never blank. */
const motionText = z
  .string()
  .trim()
  .min(1, 'Say what the motion is')
  .max(MOTION_TEXT_MAX, `Keep it to ${MOTION_TEXT_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Say what the motion is'));

/** A declared interest's note as written, without hidden marks: trimmed, and blank means none. */
const interestNote = z
  .string()
  .trim()
  .max(MOTION_INTEREST_NOTE_MAX, `Keep it to ${MOTION_INTEREST_NOTE_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

/** A seat as a motion names it: its name, and who held it when it acted. */
const seatAct = z.object({
  seatId: uuid.nullable(),
  seatName: z.string().nullable(),
  /** The person, by name; null once their account has gone. */
  name: z.string().nullable(),
});

const totals = z.object({
  yes: z.number().int(),
  no: z.number().int(),
  abstain: z.number().int(),
});

const motion = z.object({
  id: uuid,
  /** The motion this one amends; null for a main motion. */
  parentMotionId: uuid.nullable(),
  text: z.string(),
  /** Its words as moved; differs from `text` once an amendment was adopted. */
  originalText: z.string(),
  state: z.enum(MOTION_STATES),
  /** How it is voted on, once the vote is called. */
  method: z.enum(MOTION_METHODS).nullable(),
  movedBy: seatAct,
  secondedBy: seatAct.nullable(),
  /**
   * Once settled by a vote: adopted or failed, and the totals when they
   * may be shown (three votes or more, or a roll call). Null otherwise.
   */
  result: z
    .object({ adopted: z.boolean(), totals: totals.nullable(), tooFew: z.boolean() })
    .nullable(),
  /** A roll call's votes by seat, as they are cast; null for any other method. */
  rollCall: z
    .array(z.object({ seatId: uuid, seatName: z.string(), vote: z.enum(MOTION_VOTES) }))
    .nullable(),
  /** While a roll call or secret ballot is open: how many seats have voted. */
  votedCount: z.number().int().nullable(),
  /** The viewer's voting seats, and seats whose proxy they hold here, that have voted on it. */
  yourSeatsVoted: z.array(uuid),
  /**
   * Seats that declared an interest on it (a conflict of interest), in the
   * order declared, with their note: open to everyone who reads the
   * meeting. A seat that declared does not vote on it.
   */
  interests: z.array(
    z.object({
      seatId: uuid,
      seatName: z.string(),
      note: z.string().nullable(),
      declaredAt: timestamp,
    }),
  ),
  /**
   * The names you watch for in your own register of interests that its
   * words mention, for you alone: a reminder to think about declaring.
   * Empty for everyone else, and for a guest, an observer or an agent.
   */
  yourInterestHints: z.array(z.object({ entryId: uuid, watchFor: z.string() })),
  /** The decision it became, once adopted. */
  decision: z.object({ id: uuid, key: z.string() }).nullable(),
  /** The minutes it approves or corrects (O5), and the meeting they record. */
  minutes: z
    .object({
      id: uuid,
      action: z.enum(MINUTES_ACTIONS),
      meetingId: uuid,
      meetingTitle: z.string(),
      /** Their document, for the text they read now. */
      documentId: uuid,
      /** A correction's text, whole, for everyone who reads the meeting; null for an approval. */
      text: z.string().nullable(),
      /**
       * SHA-256 of the text it would make their approved version: the
       * submitted text for an approval, the corrected text for a
       * correction. Checked again when it is adopted.
       */
      textHash: z.string(),
    })
    .nullable(),
  /** Moved to adopt the meeting's consent agenda, in words Robis wrote: never amended. */
  consentAgenda: z.boolean(),
  openedAt: timestamp.nullable(),
  closedAt: timestamp.nullable(),
  createdAt: timestamp,
});

const quorumRule = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('majority') }),
  z.object({ kind: z.literal('count'), value: z.number().int().min(1).max(QUORUM_COUNT_MAX) }),
  z.object({ kind: z.literal('share'), value: z.number().int().min(1).max(100) }),
]);

/**
 * A seat voting by proxy at the meeting: through whom, whether it is used
 * now, and the instructions only for whoever may read them.
 */
const proxy = z.object({
  seatId: uuid,
  seatName: z.string(),
  /** Who casts the seat's vote, by name. */
  proxy: z.object({ userId: uuid, name: z.string() }),
  /** Used now: the seat's holder is not marked present, so the proxy votes for it. */
  inUse: z.boolean(),
  /**
   * Fixed: the seat has voted on one of the meeting's motions, so the
   * holder no longer changes or revokes it.
   */
  locked: z.boolean(),
  /** You appointed it, as the seat's holder. */
  yours: z.boolean(),
  /**
   * The holder's instructions to the proxy: read only by the holder who
   * appointed, the proxy, and owners and admins. Null for everyone else,
   * and when none were given.
   */
  instructions: z.string().nullable(),
});

/** A meeting's motions, with attendance, quorum and where the viewer stands. */
const board = z.object({
  motions: z.array(motion),
  /** Who is marked present, by name. */
  present: z.array(z.object({ userId: uuid, name: z.string() })),
  quorum: z.object({
    rule: quorumRule,
    votingSeats: z.number().int(),
    present: z.number().int(),
    needed: z.number().int(),
    met: z.boolean(),
  }),
  /**
   * Self check-in: whether people may mark themselves present now by
   * typing the code the chair shows the room, and until when. Never the
   * code: only the chair sees it, once, when check-in opens.
   */
  checkIn: z.object({ open: z.boolean(), expiresAt: timestamp.nullable() }),
  /** Proxies at this meeting, and where the reader stands with them. */
  proxies: z.object({
    /** The workspace allows proxies now: off unless an owner or admin turns it on. */
    allowed: z.boolean(),
    /** One may still be appointed for this meeting: allowed, not called off and not over. */
    open: z.boolean(),
    /** The seats with a proxy at this meeting, by seat name: seen by everyone who reads it. */
    seats: z.array(proxy),
    /** The voting seats you hold on the meeting's day, for which you may appoint a proxy. */
    appointable: z.array(z.object({ id: uuid, name: z.string() })),
    /** Who you may name as a proxy: others holding a voting seat on the meeting's day. */
    choices: z.array(z.object({ userId: uuid, name: z.string() })),
    /** The seats whose vote you cast by proxy at this meeting. */
    voteFor: z.array(z.object({ seatId: uuid, seatName: z.string(), inUse: z.boolean() })),
  }),
  you: z.object({
    /** The meeting's chair: its organiser, or an admin. */
    chair: z.boolean(),
    /** The voting seats you hold today. */
    seats: z.array(z.object({ id: uuid, name: z.string() })),
    /** Marked present, by the chair or by checking in: only those present vote. */
    present: z.boolean(),
  }),
});

export type MotionsBoard = z.infer<typeof board>;

/** Minutes' corrected text: whole, never blank. */
const correctedText = z
  .string()
  .max(MINUTES_TEXT_MAX, `Keep it to ${MINUTES_TEXT_MAX} characters`)
  .refine((text) => text.trim().length > 0, 'Give the corrected text');

/**
 * A motion about minutes (O5): to approve them, or to correct them with
 * the text that replaces theirs, whole. Moved at a later meeting than the
 * one they record. Robis writes its words, so `text` is left out.
 */
const aboutMinutes = z.discriminatedUnion('action', [
  z.object({ id: uuid, action: z.literal(MINUTES_ACTIONS[0]) }),
  z.object({ id: uuid, action: z.literal(MINUTES_ACTIONS[1]), text: correctedText }),
]);

/** Which of your voting seats acts, when you hold more than one. */
const seatChoice = z.object({ seatId: uuid.optional() });

const seatParams = meetingParams.extend({ seatId: z.string() });

/** Instructions to a proxy as written, without hidden marks: trimmed, and blank means none. */
const proxyInstructions = z
  .string()
  .trim()
  .max(PROXY_INSTRUCTIONS_MAX, `Keep it to ${PROXY_INSTRUCTIONS_MAX} characters`)
  .refine((value) => !hasControlCharacters(value), {
    message: 'Remove the control characters from the instructions',
  })
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

/** Who is named proxy, and what they are asked to do. */
const proxyBody = z.object({
  proxyUserId: uuid,
  instructions: proxyInstructions.optional(),
});

export const motionContracts = {
  'motions.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/motions',
    summary:
      'A meeting’s motions, oldest first, with who is present, quorum and the reader’s voting seats. A secret ballot shows only how many have voted while open, and only totals once closed; fewer than three votes show no totals.',
    params: meetingParams,
    response: board,
  }),
  'motions.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/motions',
    summary:
      'Move a motion, as the holder of a voting seat, with its text; or an amendment, naming the motion in debate it amends (its words replace the motion’s if adopted); or a motion to approve or correct minutes of an earlier meeting, whose words Robis writes (400 motion_text_generated if text is given; 409 not_a_later_meeting, minutes_not_submitted, minutes_not_approved, minutes_motion_open).',
    params: meetingParams,
    body: seatChoice.extend({
      /** The motion’s words; required, except for a motion about minutes, which takes none. */
      text: motionText.optional(),
      parentMotionId: uuid.optional(),
      minutes: aboutMinutes.optional(),
    }),
    status: 201,
    response: board,
  }),
  'motions.second': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/second',
    summary: 'Second a motion, as the holder of a voting seat other than the one that moved it.',
    params: motionParams,
    body: seatChoice,
    response: board,
  }),
  'motions.debate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/debate',
    summary: 'Open debate on a seconded motion: the chair’s.',
    params: motionParams,
    response: board,
  }),
  'motions.openVote': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/vote',
    summary:
      'Call the vote on a motion in debate, by a method: the chair’s. Refused (409 no_quorum, with the reason) without quorum, and (409 amendment_open) while an amendment on it is open.',
    params: motionParams,
    body: z.object({ method: z.enum(MOTION_METHODS) }),
    response: board,
  }),
  'motions.cast': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/votes',
    summary:
      'Vote once for a voting seat you hold, in a roll call or secret ballot. A roll call records the seat’s vote; a secret ballot records only that the seat voted, and adds the vote to the totals.',
    params: motionParams,
    body: seatChoice.extend({ vote: z.enum(MOTION_VOTES) }),
    response: board,
  }),
  'motions.castByProxy': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/proxy-votes',
    summary:
      'Vote once for a seat whose proxy you hold at this meeting, in a roll call or secret ballot, apart from your own seat’s vote. Only while proxies are allowed (409 proxies_off), you are marked present, and the seat’s holder is not (409 holder_present). A seat that declared an interest does not vote (409 declared_interest); your own seat’s declaration does not stop it. 403 not_your_proxy when you do not hold its proxy here.',
    params: motionParams,
    body: z.object({ seatId: uuid, vote: z.enum(MOTION_VOTES) }),
    response: board,
  }),
  'motions.declareInterest': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/interests',
    summary: `Declare an interest (a conflict of interest) on an open motion for a voting seat you hold, with an optional note of up to ${MOTION_INTEREST_NOTE_MAX} characters; you need not be marked present. It is kept for good and shown to everyone who reads the meeting, and the seat does not vote on the motion (a vote from it is 409 declared_interest). 409 already_voted for a seat that has voted on it, already_declared for a second declaration, not_open once the motion is settled.`,
    params: motionParams,
    body: seatChoice.extend({ note: interestNote.optional() }),
    response: board,
  }),
  'motions.close': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/close',
    summary:
      'Close the vote: the chair’s. A voice vote or show of hands needs the totals counted, at most one vote per voting seat present that has not declared an interest; a roll call or secret ballot is counted from the votes cast, and closes only with quorum. A secret ballot with fewer than three ballots is refused (409 too_few_ballots): void it instead. Adopted (more yes than no) becomes a decided decision linked to the meeting.',
    params: motionParams,
    body: z.object({
      totals: z
        .object({
          yes: z.number().int().min(0).max(MOTION_TOTAL_MAX),
          no: z.number().int().min(0).max(MOTION_TOTAL_MAX),
          abstain: z.number().int().min(0).max(MOTION_TOTAL_MAX),
        })
        .optional(),
    }),
    response: board,
  }),
  'motions.void': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/void',
    summary:
      'Void the vote under way: the chair’s. Its votes, ballots and totals are deleted unread, and the motion goes back to debate, where the vote may be called again.',
    params: motionParams,
    response: board,
  }),
  'motions.withdraw': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/motions/:motionId/withdraw',
    summary:
      'Withdraw a motion before its vote: by the holder of the seat that moved it, or the chair. Its open amendments go with it.',
    params: motionParams,
    response: board,
  }),
  'motions.attendance': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/attendance',
    summary:
      'Mark a member present at the meeting, or not: the chair’s. Quorum is counted from it.',
    params: meetingParams,
    body: z.object({ userId: uuid, present: z.boolean() }),
    response: board,
  }),
  'motions.checkInOpen': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/check-in/open',
    summary:
      'Open self check-in, or open it again: the chair’s. Answers with a new six-character code, given only this once (Robis keeps a hash of it), to show the room, and when it stops working (three hours on). Opening again replaces the code; the old one stops working. 409 meeting_canceled for a meeting called off.',
    params: meetingParams,
    status: 201,
    response: z.object({ code: z.string(), expiresAt: timestamp, board }),
  }),
  'motions.checkInClose': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/check-in/close',
    summary:
      'Close self check-in: the chair’s. The code stops working; whoever checked in stays present.',
    params: meetingParams,
    response: board,
  }),
  'motions.checkIn': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/check-in',
    summary:
      'Check yourself in with the code the chair shows the room, and be marked present: a person in the workspace, never an agent. Spaces, dashes and small letters in the code are ignored. 400 wrong_code for a code that is not this meeting’s, 409 check_in_closed when check-in is not open (closed, or three hours gone), 429 too_many_codes after five wrong codes for one meeting.',
    params: meetingParams,
    body: z.object({ code: z.string().trim().min(1, 'Type the code').max(CHECK_IN_TYPED_MAX) }),
    response: board,
  }),
  'motions.proxyAppoint': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/proxies',
    summary: `Appoint a proxy for a voting seat you hold on the meeting’s day: another person who holds a voting seat that day, never yourself, a guest or an agent (400 proxy_self, bad_proxy), with optional instructions of up to ${PROXY_INSTRUCTIONS_MAX} characters, read only by you, the proxy, and owners and admins. One per seat per meeting (409 proxy_exists: change it instead). 409 proxies_off unless the workspace allows proxies, meeting_over once the meeting has ended.`,
    params: meetingParams,
    body: seatChoice.extend(proxyBody.shape),
    status: 201,
    response: board,
  }),
  'motions.proxyChange': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/proxies/:seatId',
    summary:
      'Change the proxy for a voting seat you hold, or their instructions, until the seat has voted on any of the meeting’s motions (409 proxy_locked). 404 when the seat has no proxy here.',
    params: seatParams,
    body: proxyBody,
    response: board,
  }),
  'motions.proxyRevoke': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/meetings/:meetingId/proxies/:seatId',
    summary:
      'Revoke the proxy for a voting seat you hold, until the seat has voted on any of the meeting’s motions (409 proxy_locked). Allowed even while proxies are turned off.',
    params: seatParams,
    response: board,
  }),
  'motions.quorumRule': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/quorum-rule',
    summary:
      'Set the workspace’s quorum: a majority of voting seats, a number of them, or a share (a percentage). Admins and owners.',
    params: workspaceParams,
    body: z.object({ rule: quorumRule }),
    response: z.object({ rule: quorumRule }),
  }),
};
