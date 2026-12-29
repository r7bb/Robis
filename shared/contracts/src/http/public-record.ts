import { z } from 'zod';
import { DECISION_CONFIDENCE, DECISION_STATES } from '../decisions.ts';
import { MOTION_METHODS, MOTION_VOTES } from '../motions.ts';
import { PUBLIC_RECORD_KINDS } from '../public-record.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import type { DECISION_VERIFY_STATES } from './decisions.ts';
import { MINUTES_CHECK_RESULTS } from './minutes.ts';

/**
 * The public record (O6): the owner's switch and the page's address, and
 * the page itself with a check for each item, for anyone with the
 * address. Ids in paths stay plain strings: one that is not on the page
 * is a 404, as is every address that is not a live page.
 */

/**
 * What a check of one item can find: minutes' results (`intact`,
 * `changed`, `unsigned`, a key unknown or retired, a bad signature) and a
 * decision's (`intact`, `changed`, its trail event altered or missing).
 */
export const PUBLIC_RECORD_CHECK_RESULTS = [
  ...MINUTES_CHECK_RESULTS,
  'event_altered',
  'event_missing',
] as const satisfies readonly (
  | (typeof MINUTES_CHECK_RESULTS)[number]
  | (typeof DECISION_VERIFY_STATES)[number]
)[];

const tokenParams = z.object({ token: z.string() });

/** The meeting an item comes from: its title and when it started. */
const meetingRef = z.object({ title: z.string(), startsAt: timestamp });

/** A seat as the record names it: the seat alone, never the person; null once the seat has gone. */
const seatOnly = z.object({ seatName: z.string().nullable() });

const publicMotion = z.object({
  id: uuid,
  meeting: meetingRef,
  /** Its words as adopted, amendments included. */
  text: z.string(),
  /** Its words as first moved; differs from `text` once an amendment was adopted. */
  originalText: z.string(),
  method: z.enum(MOTION_METHODS),
  movedBy: seatOnly,
  secondedBy: seatOnly.nullable(),
  /** Null where the members’ view shows none: fewer than three votes, not a roll call. */
  totals: z
    .object({ yes: z.number().int(), no: z.number().int(), abstain: z.number().int() })
    .nullable(),
  /** Adopted with too few votes to show a breakdown. */
  tooFew: z.boolean(),
  /** A roll call's votes by seat; null for any other method. */
  rollCall: z.array(z.object({ seatName: z.string(), vote: z.enum(MOTION_VOTES) })).nullable(),
  /** The decision it became, when that decision is on this page; checked through it. */
  decision: z.object({ id: uuid, key: z.string() }).nullable(),
  /** When the vote closed. */
  adoptedAt: timestamp.nullable(),
});

const publicMinutes = z.object({
  id: uuid,
  meeting: meetingRef,
  /** The approved version standing: 1, and one more for each correction. */
  version: z.number().int().positive(),
  approvedAt: timestamp,
  /** The standing version's text, word for word as approved. */
  text: z.string(),
  /** SHA-256 of `text`, in hex. */
  contentHash: z.string(),
  /** Ed25519 over `statement`, base64, and the listed key that made it; null when unsigned. */
  signature: z.object({ value: z.string(), keyId: z.string() }).nullable(),
  /** The exact statement the signature covers (`minutesStatement`). */
  statement: z.string(),
});

const publicDecision = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  statement: z.string(),
  rationale: z.string().nullable(),
  confidence: z.enum(DECISION_CONFIDENCE),
  /** Decided, or since superseded or reversed; never proposed. */
  status: z.enum(DECISION_STATES),
  decidedAt: timestamp,
  /** SHA-256 of its canonical words when decided, in hex. */
  contentHash: z.string(),
  options: z.array(
    z.object({ label: z.string(), chosen: z.boolean(), reason: z.string().nullable() }),
  ),
  /** The seat that owns it, by name; never a person. */
  ownerSeat: z.string().nullable(),
});

/**
 * A meeting's notice, as its organiser published it: never its join link,
 * attendees, notes or chat. `startsAt` is the occurrence still to come.
 */
const publicNotice = z.object({
  title: z.string(),
  startsAt: timestamp,
  durationMinutes: z.number().int(),
  /** The organiser's IANA zone, which the page shows the start in. */
  timeZone: z.string(),
  /** It has a join link: the page says online, never the link. */
  online: z.boolean(),
  /** As written, plain text with its line breaks; null when none was set. */
  agenda: z.string().nullable(),
  /** Called off: shown as cancelled until it would have started. */
  canceled: z.boolean(),
});

export const publicRecordContracts = {
  'publicRecord.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/public-record',
    summary:
      'Whether this workspace’s record is public, and the page’s address while it is. Owners only.',
    params: workspaceParams,
    response: z.object({ path: z.string().nullable() }),
  }),
  'publicRecord.set': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/public-record',
    summary:
      'Turn the public record on or off; owners with a confirmed email address only. On puts adopted motions, approved minutes, decided decisions not on a private board and the meeting notices organisers chose to publish on a page anyone with its address reads; already on, the address stays. Off answers not found at that address at once and takes every meeting notice down; on again makes a new one and publishes no notice until an organiser does again.',
    params: workspaceParams,
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ path: z.string().nullable() }),
  }),
  'publicRecord.renew': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/public-record/renew',
    summary:
      'Give the public record a new address while it is on; owners with a confirmed email address only. The old address answers not found at once, as does every check under it. Conflict while the record is off.',
    params: workspaceParams,
    body: z.object({}),
    response: z.object({ path: z.string() }),
  }),
  'publicRecord.preview': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/public-record/preview',
    summary:
      'How many adopted motions, approved minutes, decided decisions and upcoming meeting notices the public record lists, or would list if turned on now: the same reads as the page, so the numbers match it. Owners only; changes nothing.',
    params: workspaceParams,
    response: z.object({
      motions: z.number().int().nonnegative(),
      minutes: z.number().int().nonnegative(),
      decisions: z.number().int().nonnegative(),
      notices: z.number().int().nonnegative(),
    }),
  }),
  'publicRecord.public': contract({
    method: 'GET',
    path: '/public/record/:token',
    summary:
      'An organization’s public record, for anyone with the address: its name, the notices of its upcoming meetings that their organisers published (soonest first, never a join link), its adopted main motions by seat, its approved minutes as approved with their hash and signature, and its decided decisions not on a private board, newest first, at most 100 of each. Not found for any address that is not a live page.',
    params: tokenParams,
    response: z.object({
      name: z.string(),
      /** Where the public keys that check a signature are listed. */
      keysPath: z.string(),
      notices: z.array(publicNotice),
      motions: z.array(publicMotion),
      minutes: z.array(publicMinutes),
      decisions: z.array(publicDecision),
    }),
  }),
  'publicRecord.verify': contract({
    method: 'GET',
    path: '/public/record/:token/verify/:kind/:id',
    summary:
      'Check one item on a public record again: approved minutes against their hash and signature, or a decided decision against the hash its audit event holds. Not found for anything not on the page.',
    params: tokenParams.extend({ kind: z.string(), id: z.string() }),
    response: z.object({
      kind: z.enum(PUBLIC_RECORD_KINDS),
      result: z.enum(PUBLIC_RECORD_CHECK_RESULTS),
    }),
  }),
};
