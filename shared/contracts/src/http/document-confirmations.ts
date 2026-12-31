import { z } from 'zod';
import { DOCUMENT_CONFIRM_PEOPLE_MAX, MY_CONFIRMS_SHOWN } from '../document-confirmations.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { contract, timestamp } from './contract.ts';
import { documentParams } from './documents.ts';

/**
 * Read and confirm: asking people to confirm they have read a published
 * document. Whoever may edit the document (and so an owner or admin) asks,
 * reminds, closes, asks again and reads who has confirmed; each person
 * asked confirms for themselves. Agents neither ask nor confirm. Ids in
 * paths stay plain strings: one that is not here is a 404.
 */

const person = z.object({
  userId: uuid,
  name: z.string(),
  username: z.string(),
  confirmedAt: timestamp.nullable(),
  /** The first characters of the text's hash they confirmed, or null. */
  version: z.string().nullable(),
  /** Whether what they confirmed is the text as it read when asked. */
  forAskedText: z.boolean(),
});

const round = z.object({
  id: uuid,
  /** Who asked; null once their account has gone. */
  askedByName: z.string().nullable(),
  everyone: z.boolean(),
  dueOn: z.string().nullable(),
  createdAt: timestamp,
  closedAt: timestamp.nullable(),
  /** The first characters of the hash of the text as it read when asked. */
  version: z.string(),
  /** Whether you are asked in this round, and when you confirmed, if you have. */
  me: z.object({ asked: z.boolean(), confirmedAt: timestamp.nullable() }),
  /**
   * For whoever may manage it, else null: the people asked who are in the
   * workspace today and may still open the document, with each one's
   * confirmation, and how many have confirmed.
   */
  people: z.array(person).nullable(),
  progress: z.object({ confirmed: z.number().int(), total: z.number().int() }).nullable(),
  /** For whoever may manage it: the text has changed since people were asked. */
  changed: z.boolean(),
  /** For whoever may manage it: when the last reminder went, if one has. */
  lastRemindedAt: timestamp.nullable(),
});

const roundAnswer = z.object({
  /** The open round, or else the last one closed; null when nobody was ever asked. */
  round: round.nullable(),
  /** Whether you may ask, remind, close and read who has confirmed. */
  canManage: z.boolean(),
});

const askBody = z
  .object({
    /** Every member who may open the document (not guests or agents). */
    everyone: z.boolean().default(false),
    /** Or these people, guests included, each of whom must be able to open it. */
    userIds: z
      .array(uuid)
      .max(DOCUMENT_CONFIRM_PEOPLE_MAX, `Ask at most ${DOCUMENT_CONFIRM_PEOPLE_MAX} people`)
      .refine((ids) => new Set(ids).size === ids.length, 'Name each person once')
      .default([]),
    dueOn: dueDateSchema.nullable().default(null),
  })
  .refine((body) => body.everyone !== body.userIds.length > 0, {
    message: 'Ask everyone, or name the people to ask',
  });

/** A document asked of you and not yet confirmed, for Your day. */
const toConfirm = z.object({
  roundId: uuid,
  documentId: uuid,
  title: z.string(),
  workspaceId: uuid,
  workspaceName: z.string(),
  askedByName: z.string().nullable(),
  askedAt: timestamp,
  dueOn: z.string().nullable(),
});

const path = '/workspaces/:workspaceId/documents/:documentId/confirmations' as const;

export const documentConfirmationContracts = {
  'documentConfirmations.mine': contract({
    method: 'GET',
    path: '/me/document-confirmations',
    summary: `Documents you are asked to confirm you have read and have not, in every workspace you are in, soonest due first, at most ${MY_CONFIRMS_SHOWN}. Only those you may still open. An agent has none.`,
    response: z.object({ documents: z.array(toConfirm) }),
  }),
  'documentConfirmations.get': contract({
    method: 'GET',
    path,
    summary:
      'A document’s read and confirm round: the open one, or else the last one closed. You see whether you are asked; whoever may edit the document also sees who has confirmed and whether the text changed since.',
    params: documentParams,
    response: roundAnswer,
  }),
  'documentConfirmations.ask': contract({
    method: 'POST',
    path,
    summary: `Ask people to confirm they have read a published document as it reads now: every member who may open it, or up to ${DOCUMENT_CONFIRM_PEOPLE_MAX} people named, with an optional due day. For whoever may edit it. One open round per document (409 round_open); not for a draft (409 draft_not_asked).`,
    params: documentParams,
    body: askBody,
    status: 201,
    response: roundAnswer,
  }),
  'documentConfirmations.again': contract({
    method: 'POST',
    path: `${path}/again`,
    summary:
      'Ask again after the text changed: the open round closes (and is kept) and a new one asks the same people about the text as it reads now, by the same due day unless another (or null for none) is given and while that day has not passed. Only when it changed (409 text_unchanged).',
    params: documentParams,
    body: z.object({ dueOn: dueDateSchema.nullable().optional() }),
    status: 201,
    response: roundAnswer,
  }),
  'documentConfirmations.confirm': contract({
    method: 'POST',
    path: `${path}/confirm`,
    summary:
      'Confirm you have read the document: records when, and the hash of the text as it reads now. Only for someone asked in the open round (403 not_asked). Already confirmed changes nothing.',
    params: documentParams,
    body: z.object({}),
    response: roundAnswer,
  }),
  'documentConfirmations.remind': contract({
    method: 'POST',
    path: `${path}/remind`,
    summary:
      'Remind everyone asked who has not confirmed, by a notification. At most once a day per round (409 reminded_recently).',
    params: documentParams,
    body: z.object({}),
    response: roundAnswer,
  }),
  'documentConfirmations.close': contract({
    method: 'POST',
    path: `${path}/close`,
    summary:
      'Close the open round. It is kept, with who confirmed, and nobody more may confirm it.',
    params: documentParams,
    body: z.object({}),
    response: roundAnswer,
  }),
  'documentConfirmations.csv': contract({
    method: 'GET',
    path: `${path}/csv`,
    summary:
      'The round shown as CSV, for whoever may edit the document: each person counted, when they confirmed and the version they confirmed. A cell that would be a formula is kept as text.',
    params: documentParams,
    response: z.object({ fileName: z.string(), csv: z.string() }),
  }),
} as const;
