import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  REIMBURSEMENT_AMOUNT_MAX_MINOR,
  REIMBURSEMENT_CHAIN_MAX,
  REIMBURSEMENT_CURRENCIES,
  REIMBURSEMENT_DECISIONS,
  REIMBURSEMENT_PURPOSE_MAX,
  REIMBURSEMENT_REASON_MAX,
  REIMBURSEMENT_STATES,
} from '../reimbursements.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Reimbursement requests (organization mode). A member files one with its
 * receipts; it goes through the workspace's approving seats in order, each
 * step decided by whoever holds that seat on the day; the paying seat then
 * records it paid. No money moves through Robis. Everyone here needs
 * `reimbursement:file` (members and up, never a guest or an agent); who
 * may read and decide which request is checked on the request itself.
 * Ids in paths stay plain strings: one that is not here is a 404.
 */

/** Words as written, without hidden marks, trimmed; nothing but those is blank. */
const words = (max: number, blank: string) =>
  z
    .string()
    .trim()
    .min(1, blank)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, blank));

const purpose = words(REIMBURSEMENT_PURPOSE_MAX, 'Say what it was for');
/** An amount in minor units, as a request or a dues period gives it. */
export const amountMinor = z
  .number()
  .int('Give the amount in cents')
  .min(1, 'Give an amount above nothing')
  .max(REIMBURSEMENT_AMOUNT_MAX_MINOR, 'That is more than one request may ask for');
/** One of the allowed currencies, as a request or a dues period gives it. */
export const currency = z.enum(REIMBURSEMENT_CURRENCIES);
const state = z.enum(REIMBURSEMENT_STATES);

/** A person as a request shows them; `name` is null once their account has gone. */
const person = z.object({ id: uuid.nullable(), name: z.string().nullable() });

const receipt = z.object({
  id: uuid,
  contentType: z.string(),
  bytes: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  /** A PDF's file name; an image has none. */
  name: z.string().nullable(),
  createdAt: timestamp,
  /** The members-only route that serves it. */
  url: z.string(),
});

const step = z.object({
  position: z.number().int(),
  seatId: uuid.nullable(),
  /** The seat's name when the request was submitted. */
  seatName: z.string(),
  decision: z.enum(REIMBURSEMENT_DECISIONS).nullable(),
  decidedBy: person.nullable(),
  decidedAt: timestamp.nullable(),
  /** Why it was sent back. */
  reason: z.string().nullable(),
  /**
   * Whoever holds the seat today and decides the step it waits on; null for
   * other steps, and when nobody holds it or its holder filed the request or
   * approved an earlier step (then an owner or admin decides).
   */
  holder: person.nullable(),
});

const summary = z.object({
  id: uuid,
  purpose: z.string(),
  amountMinor: z.number().int(),
  currency,
  spentOn: z.string(),
  state,
  requester: person,
  /** How many times it was submitted. */
  round: z.number().int(),
  /** The seat it is with, while submitted, and since when. */
  waitingOn: z
    .object({ seatName: z.string(), since: timestamp, holderName: z.string().nullable() })
    .nullable(),
  /** Why it was last sent back, while it is. */
  sentBackReason: z.string().nullable(),
  receiptCount: z.number().int(),
  /** The budget line it counts against, with its budget; null when none. */
  budgetLine: z
    .object({
      id: uuid,
      name: z.string(),
      budgetId: uuid,
      budgetName: z.string(),
      /** Its budget was archived: the line stays, read only. */
      archived: z.boolean(),
    })
    .nullable(),
  submittedAt: timestamp.nullable(),
  approvedAt: timestamp.nullable(),
  paidOn: z.string().nullable(),
  withdrawnAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const detail = summary.extend({
  /** The latest round's steps, in order. */
  steps: z.array(step),
  receipts: z.array(receipt),
  /** What the reader may do with it now. */
  may: z.object({
    edit: z.boolean(),
    submit: z.boolean(),
    withdraw: z.boolean(),
    decide: z.boolean(),
    pay: z.boolean(),
    /** Pick the budget line it counts against: an owner or admin, an approving seat, or its requester while they may change it. */
    setBudgetLine: z.boolean(),
  }),
});

const chainSeat = z.object({
  seatId: uuid,
  name: z.string(),
  holder: person.nullable(),
});

const requestParams = workspaceParams.extend({ requestId: z.string() });
/** A spending line of a budget in use, or null for none. */
const budgetLineId = uuid.nullable();
const one = z.object({ request: detail });

/** Filters on a list or a CSV: by status, and by the day spent, both days included. */
const filters = {
  state: state.optional(),
  from: dueDateSchema.optional(),
  to: dueDateSchema.optional(),
};

export const reimbursementContracts = {
  'reimbursements.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/reimbursements',
    summary:
      'Reimbursement requests: your own (`mine`), those waiting for you to decide (`queue`), or every one you may read (`all`), newest first, filtered by status and the day spent.',
    params: workspaceParams,
    query: z.object({ view: z.enum(['mine', 'queue', 'all']).default('mine'), ...filters }),
    response: z.object({
      requests: z.array(summary),
      /** Whether the reader sets the chain and the currency. */
      mayManage: z.boolean(),
    }),
  }),
  'reimbursements.csv': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/reimbursements/csv',
    summary:
      'The approved and paid requests you may read as CSV, for a spreadsheet: amount, currency, purpose, day, status, requester and each approving seat with who held it. A cell that would be a formula is kept as text.',
    params: workspaceParams,
    query: z.object(filters),
    response: z.object({ fileName: z.string(), csv: z.string() }),
  }),
  'reimbursements.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/reimbursements/:requestId',
    summary: 'One request, with its steps and receipts, and what you may do with it now.',
    params: requestParams,
    response: one,
  }),
  'reimbursements.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements',
    summary:
      'Start a request as a draft: what it was for, the amount in cents in one of the allowed currencies, and the day it was spent. Add its receipts, then submit it.',
    params: workspaceParams,
    body: z.object({
      purpose,
      amountMinor,
      currency,
      spentOn: dueDateSchema,
      budgetLineId: budgetLineId.optional(),
    }),
    status: 201,
    response: one,
  }),
  'reimbursements.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/reimbursements/:requestId',
    summary: 'Change your draft, or a request sent back to you, before submitting it again.',
    params: requestParams,
    body: z
      .object({ purpose, amountMinor, currency, spentOn: dueDateSchema, budgetLineId })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: one,
  }),
  'reimbursements.addReceipt': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/receipts',
    summary:
      "Add a receipt to your draft or a request sent back to you: an image (re-encoded without its metadata) or a PDF (rewritten without its metadata, scripts and embedded files), up to 8 MB, within the workspace's storage limit. `name` is the file name a PDF downloads under.",
    params: requestParams,
    query: z.object({ name: z.string().max(500).optional() }),
    rawBody: 'image/* or application/pdf',
    status: 201,
    response: z.object({ receipt }),
  }),
  'reimbursements.removeReceipt': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/receipts/:receiptId',
    summary: 'Take a receipt off your draft or a request sent back to you.',
    params: requestParams.extend({ receiptId: z.string() }),
    status: 204,
    response: null,
  }),
  'reimbursements.submit': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/submit',
    summary:
      'Submit your request, with at least one receipt: it goes to the first approving seat, and starts the chain again when it was sent back.',
    params: requestParams,
    response: one,
  }),
  'reimbursements.approve': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/approve',
    summary:
      'Approve the step a request waits on, as its seat’s holder today (or an admin where they may not), for the amount and currency you saw: a request changed since is refused with 409.',
    params: requestParams,
    body: z.object({ amountMinor, currency }),
    response: one,
  }),
  'reimbursements.sendBack': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/send-back',
    summary:
      'Send a request back to its requester with a reason, as the holder of the seat it waits on (or an admin where they may not).',
    params: requestParams,
    body: z.object({ reason: words(REIMBURSEMENT_REASON_MAX, 'Say why it goes back') }),
    response: one,
  }),
  'reimbursements.withdraw': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/withdraw',
    summary: 'Withdraw your request, any time before it is approved.',
    params: requestParams,
    response: one,
  }),
  'reimbursements.setBudgetLine': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/budget-line',
    summary:
      'Set or clear the budget line a request counts against: a spending line of a budget in use. An owner or admin or an approving seat, at any time; its requester while it is a draft or sent back.',
    params: requestParams,
    body: z.object({ budgetLineId }),
    response: one,
  }),
  'reimbursements.markPaid': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/reimbursements/:requestId/paid',
    summary:
      'Record an approved request as paid on a day, as the holder of the paying seat (the first in its chain), or an admin where they may not. Robis moves no money.',
    params: requestParams,
    body: z.object({ paidOn: dueDateSchema }),
    response: one,
  }),
  'reimbursements.settings': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/reimbursement-settings',
    summary:
      'The approving seats in order, each with who holds it today, the first also the paying seat; whether it is the default chain; and the currency requests start in.',
    params: workspaceParams,
    response: z.object({
      chain: z.array(chainSeat),
      isDefault: z.boolean(),
      currency,
      mayManage: z.boolean(),
    }),
  }),
  'reimbursements.setSettings': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/reimbursement-settings',
    summary:
      'Set the approving seats in order (the first also pays) and the currency requests start in. Requests already submitted keep the chain they were submitted with.',
    params: workspaceParams,
    body: z.object({
      seatIds: z
        .array(uuid)
        .min(1, 'Pick at least one seat')
        .max(REIMBURSEMENT_CHAIN_MAX, `Pick at most ${REIMBURSEMENT_CHAIN_MAX} seats`)
        .refine((ids) => new Set(ids).size === ids.length, 'Pick each seat once'),
      currency,
    }),
    response: z.object({
      chain: z.array(chainSeat),
      isDefault: z.boolean(),
      currency,
      mayManage: z.boolean(),
    }),
  }),
};
