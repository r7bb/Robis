import {
  type AuditActor,
  holdLock,
  notify,
  recordAudit,
  reimbursementApprovers,
  reimbursementReceipts,
  reimbursementRequests,
  reimbursementSettings,
  reimbursementSteps,
  seatHolders,
  seats,
  type Tx,
} from '@robis/database';
import {
  afterApproval,
  type NotificationChange,
  type ReimbursementCurrency,
  requesterMayEdit,
  requesterMayWithdraw,
} from '@robis/shared';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import { lineToCount } from '../budgets/store.ts';
import { ApiError } from '../errors.ts';
import {
  approversBefore,
  deciderIds,
  holderOf,
  latestRound,
  mayDecide,
  mayPay,
  mayPutOnLine,
  type Reader,
  type RequestRow,
  requestFor,
  stepsOf,
} from './access.ts';
import { chainOf } from './store.ts';

/**
 * Reimbursement requests' writes (organization mode), each inside the
 * caller's transaction with its audit event (`reimbursement.*`, never a
 * receipt's contents) and the notices it sends. The routes check
 * membership; these keep the rules: only the requester changes, submits or
 * withdraws their own; each step is decided by whoever may (`stepDecider`);
 * an approval names the amount it was given for; and a request is locked
 * while it changes, so two decisions never cross.
 */

type Actor = AuditActor & { id: string };

export type RequestInput = {
  purpose: string;
  amountMinor: number;
  currency: ReimbursementCurrency;
  spentOn: string;
  /** The budget line it counts against; null for none. */
  budgetLineId?: string | null;
};

const DAY_MS = 86_400_000;

/** A day spent no later than tomorrow (UTC), wherever the requester's day begins. */
function assertSpentBy(spentOn: string, today: string) {
  const latest = new Date(Date.parse(`${today}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
  if (spentOn > latest) {
    throw ApiError.badRequest('That day has not come yet', 'spent_in_future');
  }
}

const about = (workspaceId: string, requestId: string) => ({
  workspaceId,
  entityType: 'reimbursement',
  entityId: requestId,
});

/**
 * What an audit event keeps of a request, never what a receipt shows. Its
 * purpose is the requester's own words about what they bought, so it is a
 * personal field of theirs, kept outside the hashed payload and erased
 * with their account (`audit-redaction.ts`); the rest is the record.
 */
const facts = (row: RequestRow) => ({
  payload: { amountMinor: row.amountMinor, currency: row.currency, spentOn: row.spentOn },
  ...(row.requesterId
    ? { personal: { subjectId: row.requesterId, fields: { purpose: row.purpose } } }
    : {}),
});

/** Each must be a word the notifications list knows, or the list would not parse. */
type Change = Extract<NotificationChange, 'waiting' | 'approved' | 'to_pay' | 'sent_back' | 'paid'>;

/** Tell people of a change to a request: once per change, as the dedupe key says. */
async function tell(
  tx: Tx,
  row: RequestRow,
  asked: { to: readonly string[]; actorId: string; change: Change; key: string; body?: string },
) {
  const to = [...new Set(asked.to)].filter((id) => id !== asked.actorId);
  if (to.length === 0) return;
  await notify(
    tx,
    to.map((userId) => ({
      userId,
      workspaceId: row.workspaceId,
      actorId: asked.actorId,
      kind: 'reimbursement',
      entityType: 'reimbursement',
      entityId: row.id,
      dedupeKey: `reimbursement:${row.id}:${asked.key}`,
      payload: {
        reimbursementId: row.id,
        title: row.purpose,
        change: asked.change,
        ...(asked.body ? { body: asked.body } : {}),
      },
    })),
  );
}

/**
 * Tell whoever pays an approved request that it is ready: the paying
 * seat's holder today, or the admins where that holder may not pay it.
 */
async function tellPayer(tx: Tx, row: RequestRow, actorId: string, today: string) {
  const round = latestRound(row, await stepsOf(tx, row.workspaceId, [row.id]));
  const paying = round.find((s) => s.position === 0);
  if (!paying) return;
  const holders = await seatHolders(tx, row.workspaceId, today);
  const to = await deciderIds(tx, row.workspaceId, {
    holderId: holderOf(holders, paying.seatId),
    requesterId: row.requesterId,
    earlierApprovers: [],
  });
  await tell(tx, row, {
    to,
    actorId,
    change: 'to_pay',
    key: `${row.round}:to_pay`,
    body: paying.seatName,
  });
}

/** Tell whoever decides the step a request now waits on. */
async function tellNextDecider(tx: Tx, row: RequestRow, actorId: string, today: string) {
  if (row.step === null) return;
  const round = latestRound(row, await stepsOf(tx, row.workspaceId, [row.id]));
  const step = round.find((s) => s.position === row.step);
  if (!step) return;
  const holders = await seatHolders(tx, row.workspaceId, today);
  const to = await deciderIds(tx, row.workspaceId, {
    holderId: holderOf(holders, step.seatId),
    requesterId: row.requesterId,
    earlierApprovers: approversBefore(round, step.position),
  });
  await tell(tx, row, {
    to,
    actorId,
    change: 'waiting',
    key: `${row.round}:${step.position}`,
    body: step.seatName,
  });
}

async function update(tx: Tx, row: RequestRow, set: Partial<RequestRow>) {
  const [after] = await tx
    .update(reimbursementRequests)
    .set({ ...set, updatedAt: new Date() })
    .where(
      and(
        eq(reimbursementRequests.id, row.id),
        eq(reimbursementRequests.workspaceId, row.workspaceId),
      ),
    )
    .returning();
  return after!;
}

/**
 * Wait for a check and keep its refusal, rather than throwing at once: so
 * a lock can be taken early, and the refusal given after the checks that
 * should come first. Anything other than a refusal is thrown as it is.
 */
async function refusalOf(check: Promise<unknown>): Promise<ApiError | null> {
  try {
    await check;
    return null;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
}

/** The requester's own request, locked, while they may still change it. */
async function ownEditable(tx: Tx, workspaceId: string, requestId: string, reader: Reader) {
  const row = await requestFor(tx, workspaceId, requestId, reader, { lock: true });
  if (row.requesterId !== reader.userId) throw ApiError.forbidden();
  if (!requesterMayEdit(row.state)) {
    throw ApiError.conflict('Only a draft or a request sent back can change', 'not_editable');
  }
  return row;
}

/** Start a request as a draft. */
export async function createRequest(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; input: RequestInput; today: string },
) {
  assertSpentBy(asked.input.spentOn, asked.today);
  if (asked.input.budgetLineId) await lineToCount(tx, asked.workspaceId, asked.input.budgetLineId);
  const [made] = await tx
    .insert(reimbursementRequests)
    .values({ workspaceId: asked.workspaceId, requesterId: actor.id, ...asked.input })
    .returning();
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, made!.id),
    eventType: 'reimbursement.created',
    ...facts(made!),
  });
  return made!;
}

/** Change a draft, or a request sent back. */
export async function updateRequest(
  tx: Tx,
  actor: Actor,
  asked: {
    workspaceId: string;
    requestId: string;
    input: Partial<RequestInput>;
    reader: Reader;
    today: string;
  },
) {
  // The line (and its budget) are locked before the request, in the order
  // a budget edit takes them, so the two never wait on each other.
  const lineId = asked.input.budgetLineId;
  const lineRefused = lineId ? await refusalOf(lineToCount(tx, asked.workspaceId, lineId)) : null;
  const before = await ownEditable(tx, asked.workspaceId, asked.requestId, asked.reader);
  if (asked.input.spentOn) assertSpentBy(asked.input.spentOn, asked.today);
  // A line already on the request stays fine even if its budget has since been archived.
  if (lineRefused && lineId !== before.budgetLineId) throw lineRefused;
  const after = await update(tx, before, asked.input);
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, before.id),
    eventType: 'reimbursement.updated',
    ...facts(after),
    payload: { ...facts(after).payload, fields: Object.keys(asked.input).sort() },
  });
  return after;
}

/**
 * Submit a request: no receipt, no request. It takes a copy of the chain
 * as it stands (a new round when it was sent back) and goes to its first
 * seat, whose holder is told.
 */
export async function submitRequest(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; requestId: string; reader: Reader; today: string },
) {
  const before = await ownEditable(tx, asked.workspaceId, asked.requestId, asked.reader);
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(reimbursementReceipts)
    .where(
      and(
        eq(reimbursementReceipts.workspaceId, asked.workspaceId),
        eq(reimbursementReceipts.requestId, before.id),
      ),
    );
  if (n === 0) throw ApiError.conflict('No receipt, no request: add one first', 'no_receipt');
  const { chain } = await chainOf(tx, asked.workspaceId);
  if (chain.length === 0) {
    throw ApiError.conflict(
      'Nobody approves requests here yet: an admin sets the seats first',
      'no_chain',
    );
  }
  const round = before.round + 1;
  await tx.insert(reimbursementSteps).values(
    chain.map((seat, position) => ({
      workspaceId: asked.workspaceId,
      requestId: before.id,
      round,
      position,
      seatId: seat.id,
      seatName: seat.name,
    })),
  );
  const now = new Date();
  const after = await update(tx, before, {
    state: 'submitted',
    round,
    step: 0,
    waitingSince: now,
    submittedAt: now,
  });
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, before.id),
    eventType: 'reimbursement.submitted',
    ...facts(after),
    payload: {
      ...facts(after).payload,
      round,
      seatIds: chain.map((seat) => seat.id),
      receipts: n,
    },
  });
  await tellNextDecider(tx, after, actor.id, asked.today);
  return after;
}

type Deciding = { workspaceId: string; requestId: string; reader: Reader; today: string };

/** The request, locked, with the step it waits on and how the reader may decide it. */
async function forDecision(tx: Tx, asked: Deciding) {
  const row = await requestFor(tx, asked.workspaceId, asked.requestId, asked.reader, {
    lock: true,
  });
  if (row.state !== 'submitted') {
    throw ApiError.conflict('This request is not waiting for anyone', 'not_waiting');
  }
  const round = latestRound(row, await stepsOf(tx, asked.workspaceId, [row.id]));
  const holders = await seatHolders(tx, asked.workspaceId, asked.today);
  const as = mayDecide({ row, round, holders, reader: asked.reader });
  if (!as) throw ApiError.forbidden('Only whoever holds this step’s seat today decides it');
  const step = round.find((s) => s.position === row.step)!;
  return { row, round, step, as };
}

/** Decide the step: approved or sent back, by whom, when, and why. */
async function decideStep(
  tx: Tx,
  step: { id: string },
  actorId: string,
  decision: { decision: 'approved' } | { decision: 'sent_back'; reason: string },
) {
  await tx
    .update(reimbursementSteps)
    .set({
      decision: decision.decision,
      reason: decision.decision === 'sent_back' ? decision.reason : null,
      decidedBy: actorId,
      decidedAt: new Date(),
    })
    .where(and(eq(reimbursementSteps.id, step.id), isNull(reimbursementSteps.decision)));
}

/**
 * Approve the step a request waits on, for the amount the approver saw:
 * changed since, it is refused. The last approval approves the request,
 * and its requester and whoever pays it are told; any other moves it to
 * the next seat.
 */
export async function approveRequest(
  tx: Tx,
  actor: Actor,
  asked: Deciding & { seen: { amountMinor: number; currency: string } },
) {
  const { row, round, step, as } = await forDecision(tx, asked);
  if (row.amountMinor !== asked.seen.amountMinor || row.currency !== asked.seen.currency) {
    throw ApiError.conflict('The amount changed since you looked: read it again', 'changed');
  }
  await decideStep(tx, step, actor.id, { decision: 'approved' });
  const next = afterApproval(step.position, round.length);
  const now = new Date();
  const after = await update(
    tx,
    row,
    next === 'approved'
      ? { state: 'approved', step: null, approvedAt: now, waitingSince: now }
      : { step: next, waitingSince: now },
  );
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, row.id),
    eventType: 'reimbursement.approved',
    payload: {
      round: row.round,
      position: step.position,
      seatId: step.seatId,
      seatName: step.seatName,
      as,
      amountMinor: row.amountMinor,
      currency: row.currency,
      last: next === 'approved',
    },
  });
  if (next === 'approved') {
    await tell(tx, after, {
      to: row.requesterId ? [row.requesterId] : [],
      actorId: actor.id,
      change: 'approved',
      key: `${row.round}:approved`,
    });
    await tellPayer(tx, after, actor.id, asked.today);
  } else {
    await tellNextDecider(tx, after, actor.id, asked.today);
  }
  return after;
}

/** Send a request back to its requester with a reason, who is told. */
export async function sendBackRequest(tx: Tx, actor: Actor, asked: Deciding & { reason: string }) {
  const { row, step, as } = await forDecision(tx, asked);
  await decideStep(tx, step, actor.id, { decision: 'sent_back', reason: asked.reason });
  const after = await update(tx, row, { state: 'sent_back', step: null, waitingSince: new Date() });
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, row.id),
    eventType: 'reimbursement.sent_back',
    payload: {
      round: row.round,
      position: step.position,
      seatId: step.seatId,
      seatName: step.seatName,
      as,
    },
  });
  await tell(tx, after, {
    to: row.requesterId ? [row.requesterId] : [],
    actorId: actor.id,
    change: 'sent_back',
    key: `${row.round}:sent_back`,
    body: asked.reason,
  });
  return after;
}

/** Withdraw your own request, any time before it is approved. */
export async function withdrawRequest(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; requestId: string; reader: Reader },
) {
  const row = await requestFor(tx, asked.workspaceId, asked.requestId, asked.reader, {
    lock: true,
  });
  if (row.requesterId !== asked.reader.userId) throw ApiError.forbidden();
  if (!requesterMayWithdraw(row.state)) {
    throw ApiError.conflict('An approved request cannot be withdrawn', 'not_withdrawable');
  }
  const after = await update(tx, row, { state: 'withdrawn', step: null, withdrawnAt: new Date() });
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, row.id),
    eventType: 'reimbursement.withdrawn',
    ...facts(row),
    payload: { ...facts(row).payload, from: row.state },
  });
  return after;
}

/**
 * Record an approved request paid on a day, as the paying seat's holder
 * (or an admin where they may not). Robis moves no money; this is the
 * record. Its requester is told.
 */
export async function markPaid(tx: Tx, actor: Actor, asked: Deciding & { paidOn: string }) {
  const row = await requestFor(tx, asked.workspaceId, asked.requestId, asked.reader, {
    lock: true,
  });
  if (row.state !== 'approved') {
    throw ApiError.conflict('Only an approved request is paid', 'not_approved');
  }
  assertSpentBy(asked.paidOn, asked.today);
  const approvedOn = row.approvedAt?.toISOString().slice(0, 10) ?? asked.paidOn;
  if (asked.paidOn < approvedOn) {
    throw ApiError.badRequest(
      'A request is paid on or after the day it was approved',
      'before_approval',
    );
  }
  const round = latestRound(row, await stepsOf(tx, asked.workspaceId, [row.id]));
  const holders = await seatHolders(tx, asked.workspaceId, asked.today);
  const as = mayPay({ row, round, holders, reader: asked.reader });
  if (!as) throw ApiError.forbidden('Only whoever holds the paying seat today records it paid');
  const after = await update(tx, row, { state: 'paid', paidOn: asked.paidOn, paidBy: actor.id });
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, row.id),
    eventType: 'reimbursement.paid',
    payload: { amountMinor: row.amountMinor, currency: row.currency, paidOn: asked.paidOn, as },
  });
  await tell(tx, after, {
    to: row.requesterId ? [row.requesterId] : [],
    actorId: actor.id,
    change: 'paid',
    key: 'paid',
  });
  return after;
}

/**
 * Put a request on a budget's spending line, or take it off (null): an
 * owner or admin or anyone in its chain at any time, its requester while
 * they may change it (`mayPutOnLine`). The line is a spending line of a
 * budget in use here. The same again changes nothing.
 */
export async function setBudgetLine(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; requestId: string; reader: Reader; budgetLineId: string | null },
) {
  // The line (and its budget) are locked before the request, in the order
  // a budget edit takes them, so the two never wait on each other.
  const lineAsked = asked.budgetLineId
    ? lineToCount(tx, asked.workspaceId, asked.budgetLineId)
    : Promise.resolve(null);
  const lineRefused = await refusalOf(lineAsked);
  const row = await requestFor(tx, asked.workspaceId, asked.requestId, asked.reader, {
    lock: true,
  });
  const steps = await stepsOf(tx, asked.workspaceId, [row.id]);
  if (!mayPutOnLine(row, steps, asked.reader)) {
    throw ApiError.forbidden('Only an owner or admin, or an approving seat, may pick its line');
  }
  if (row.budgetLineId === asked.budgetLineId) return row;
  if (lineRefused) throw lineRefused;
  const line = await lineAsked;
  const after = await update(tx, row, { budgetLineId: asked.budgetLineId });
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, row.id),
    eventType: 'reimbursement.budget_line_set',
    ...facts(after),
    payload: {
      ...facts(after).payload,
      line: line?.name ?? null,
      budget: line?.budgetName ?? null,
    },
  });
  return after;
}

/** Changes to a workspace's chain, one at a time. */
const chainLock = (workspaceId: string) => `reimbursement-chain:${workspaceId}`;

/**
 * Set the approving seats in order, each this workspace's and in use, and
 * the currency requests start in. Requests already submitted keep theirs.
 */
export async function setSettings(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; seatIds: readonly string[]; currency: ReimbursementCurrency },
) {
  const { workspaceId, seatIds, currency } = asked;
  await holdLock(tx, chainLock(workspaceId));
  const found = await tx
    .select({ id: seats.id })
    .from(seats)
    .where(
      and(
        eq(seats.workspaceId, workspaceId),
        inArray(seats.id, [...seatIds]),
        isNull(seats.archivedAt),
      ),
    );
  if (found.length !== seatIds.length) throw ApiError.notFound('Seat not found');
  await tx
    .delete(reimbursementApprovers)
    .where(eq(reimbursementApprovers.workspaceId, workspaceId));
  await tx
    .insert(reimbursementApprovers)
    .values(seatIds.map((seatId, position) => ({ workspaceId, position, seatId })));
  await tx
    .insert(reimbursementSettings)
    .values({ workspaceId, currency, updatedBy: actor.id })
    .onConflictDoUpdate({
      target: reimbursementSettings.workspaceId,
      set: { currency, updatedBy: actor.id, updatedAt: new Date() },
    });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'reimbursement.settings_changed',
    payload: { seatIds: [...seatIds], currency },
  });
}
