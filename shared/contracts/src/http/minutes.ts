import { z } from 'zod';
import { MINUTES_STATES } from '../minutes.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Minutes of a meeting (organization mode, O5). Whoever may read the
 * meeting reads its minutes; its chair (the organiser, or an admin, never
 * a guest, an observer or an agent) drafts and submits them. A motion at
 * a later meeting approves or corrects them (`motions.create` with
 * `minutes`). Ids in paths stay plain strings: one that is not here is a
 * 404.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });
const minutesParams = workspaceParams.extend({ minutesId: z.string() });

/** A motion that approved or corrected them, and the meeting it was adopted at. */
const approvedBy = z.object({ motionId: uuid, meetingId: uuid, meetingTitle: z.string() });

/**
 * The result of checking approved minutes again: `intact` when the text
 * kept, the document and the hash agree and the signature holds;
 * `changed` when the text or the document no longer match the hash;
 * `unsigned` when they agree but no proof key was set to sign them;
 * `unknown_key` when the key named is not one this server knows (it may
 * have been dropped), `key_retired` when it was retired before they were
 * approved, and `bad_signature` when the signature does not hold.
 */
export const MINUTES_CHECK_RESULTS = [
  'intact',
  'changed',
  'unsigned',
  'unknown_key',
  'key_retired',
  'bad_signature',
] as const;

const view = z.object({
  id: uuid,
  meetingId: uuid,
  state: z.enum(MINUTES_STATES),
  /** The approved version standing now; 0 before approval. */
  version: z.number().int(),
  document: z.object({ id: uuid, title: z.string() }),
  /** Who drafted them, by name; null once their account has gone. */
  draftedBy: z.string().nullable(),
  submittedAt: timestamp.nullable(),
  /** SHA-256 of the text as submitted, in hex; the approving motion names it. */
  submittedHash: z.string().nullable(),
  approvedAt: timestamp.nullable(),
  approvedBy: approvedBy.nullable(),
  /** SHA-256 of the approved text, in hex. */
  contentHash: z.string().nullable(),
  /** The proof key that signed them; its public half is at `/public/proof-keys`. */
  keyId: z.string().nullable(),
  /** The check, run as they are read; null before approval. */
  check: z.object({ result: z.enum(MINUTES_CHECK_RESULTS) }).nullable(),
  /** Every approved version, newest first, each kept as it was approved. */
  versions: z.array(
    z.object({
      version: z.number().int(),
      approvedAt: timestamp,
      contentHash: z.string(),
      signed: z.boolean(),
      approvedBy: approvedBy.nullable(),
    }),
  ),
});

export type MinutesView = z.infer<typeof view>;

const answer = z.object({
  minutes: view.nullable(),
  /** Whether you chair the meeting, and so may draft and submit its minutes. */
  you: z.object({ mayDraft: z.boolean() }),
});

export const minutesContracts = {
  'minutes.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/minutes',
    summary:
      'A meeting’s minutes, if drafted: their state, document, approval and every approved version, with the check run again as they are read.',
    params: meetingParams,
    response: answer,
  }),
  'minutes.draft': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/minutes',
    summary:
      'Draft the meeting’s minutes: a text document written from the record (date, attendance with apologies, absent voting seat holders by name and the seats that voted by proxy (seat and proxy, never the instructions), quorum, and whether it was called at short notice when the workspace asks for days of notice, agenda with its items numbered, notes, motions and decisions, then any written resolutions that passed, failed or lapsed since the last meeting, with their counts and never their notes) in your language. The chair’s; once per meeting (409 minutes_exist).',
    params: meetingParams,
    status: 201,
    response: answer,
  }),
  'minutes.submit': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/minutes/:minutesId/submit',
    summary:
      'Submit drafted minutes for approval at a later meeting: the chair’s. Their text is hashed and their document turns read only (409 minutes_submitted to any write) until a motion approves them or the chair takes them back to draft. Refused at a cancelled meeting (409 meeting_canceled).',
    params: minutesParams,
    response: answer,
  }),
  'minutes.withdraw': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/minutes/:minutesId/withdraw',
    summary:
      'Take submitted minutes back to draft, to edit them again: the chair’s, and not while a motion on them is open (409 minutes_motion_open).',
    params: minutesParams,
    response: answer,
  }),
  'minutes.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/minutes',
    summary:
      'The workspace’s minutes, newest meeting first: what a motion at a later meeting may approve (submitted) or correct (approved).',
    params: workspaceParams,
    response: z.object({
      minutes: z.array(
        z.object({
          id: uuid,
          meetingId: uuid,
          meetingTitle: z.string(),
          meetingStartsAt: timestamp,
          documentId: uuid,
          state: z.enum(MINUTES_STATES),
          version: z.number().int(),
          approvedAt: timestamp.nullable(),
        }),
      ),
    }),
  }),
};
