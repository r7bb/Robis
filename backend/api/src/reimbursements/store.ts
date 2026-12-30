import {
  budgetLines,
  budgets,
  type Executor,
  reimbursementApprovers,
  reimbursementReceipts,
  reimbursementRequests,
  reimbursementSettings,
  type SeatHolder,
  seatHolders,
  seats,
  users,
} from '@robis/database';
import {
  defaultChain,
  REIMBURSEMENT_DEFAULT_CURRENCY,
  REIMBURSEMENT_LIST_MAX,
  type ReimbursementCsvRow,
  type ReimbursementCurrency,
  type ReimbursementState,
  requesterMayEdit,
  requesterMayWithdraw,
} from '@robis/shared';
import { and, asc, count, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import {
  approversBefore,
  latestRound,
  mayDecide,
  mayPay,
  mayPutOnLine,
  type Reader,
  type RequestRow,
  readableBy,
  type StepRow,
  stepsOf,
} from './access.ts';

/**
 * Reimbursement requests read for the API (organization mode): lists, one
 * request with its steps and receipts, a treasurer's CSV rows, and the
 * workspace's chain. Every query is held to the workspace; who holds a
 * seat is read for today (`seatHolders`), so a change of officers shows at
 * once.
 */

export type ListFilters = { state?: ReimbursementState; from?: string; to?: string };
export type ListView = 'mine' | 'queue' | 'all';

type Holders = Map<string, SeatHolder>;

/** People's names by id; a gone account is not in the map. */
export async function namesOf(db: Executor, ids: readonly (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, wanted));
  return new Map(rows.map((row) => [row.id, row.name]));
}

async function receiptCounts(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ requestId: reimbursementReceipts.requestId, n: count() })
    .from(reimbursementReceipts)
    .where(
      and(
        eq(reimbursementReceipts.workspaceId, workspaceId),
        inArray(reimbursementReceipts.requestId, [...ids]),
      ),
    )
    .groupBy(reimbursementReceipts.requestId);
  return new Map(rows.map((row) => [row.requestId, row.n]));
}

type LineShown = {
  id: string;
  name: string;
  budgetId: string;
  budgetName: string;
  archived: boolean;
};

type Context = {
  steps: StepRow[];
  names: Map<string, string>;
  counts: Map<string, number>;
  holders: Holders;
  lines: Map<string, LineShown>;
};

/** The budget lines these requests count against, each with its budget, by id. */
async function linesOf(db: Executor, workspaceId: string, rows: readonly RequestRow[]) {
  const ids = [...new Set(rows.flatMap((row) => (row.budgetLineId ? [row.budgetLineId] : [])))];
  if (ids.length === 0) return new Map<string, LineShown>();
  const found = await db
    .select({
      id: budgetLines.id,
      name: budgetLines.name,
      budgetId: budgets.id,
      budgetName: budgets.name,
      archivedAt: budgets.archivedAt,
    })
    .from(budgetLines)
    .innerJoin(
      budgets,
      and(eq(budgets.id, budgetLines.budgetId), eq(budgets.workspaceId, budgetLines.workspaceId)),
    )
    .where(and(eq(budgetLines.workspaceId, workspaceId), inArray(budgetLines.id, ids)));
  return new Map(
    found.map(({ archivedAt, ...line }) => [line.id, { ...line, archived: archivedAt !== null }]),
  );
}

/** What the views of these requests need, read in a handful of queries. */
async function contextOf(
  db: Executor,
  workspaceId: string,
  rows: readonly RequestRow[],
  today: string,
): Promise<Context> {
  const ids = rows.map((row) => row.id);
  const [steps, counts, holders, lines] = await Promise.all([
    stepsOf(db, workspaceId, ids),
    receiptCounts(db, workspaceId, ids),
    seatHolders(db, workspaceId, today),
    linesOf(db, workspaceId, rows),
  ]);
  const names = await namesOf(db, [
    ...rows.map((row) => row.requesterId),
    ...steps.map((step) => step.decidedBy),
  ]);
  return { steps, names, counts, holders, lines };
}

/** Whoever holds a seat today, as a request shows them; null when nobody does. */
function holderPerson(holders: Holders, seatId: string | null) {
  const holder = seatId ? holders.get(seatId) : undefined;
  return holder ? { id: holder.userId, name: holder.name } : null;
}

/**
 * Whoever decides the step a request waits on, as it shows them: the
 * seat's holder today, unless they filed the request or approved an
 * earlier step of this round. Then, as when nobody holds the seat, null:
 * an owner or admin decides it.
 */
function deciderShown(holders: Holders, row: RequestRow, round: readonly StepRow[], step: StepRow) {
  const holder = holderPerson(holders, step.seatId);
  if (!holder?.id) return holder;
  const barred =
    holder.id === row.requesterId || approversBefore(round, step.position).includes(holder.id);
  return barred ? null : holder;
}

const personOf = (names: Map<string, string>, id: string | null) => ({
  id,
  name: id ? (names.get(id) ?? null) : null,
});

/** One request as a list shows it: where it stands, and with whom. */
function summaryOf(row: RequestRow, context: Context) {
  const round = latestRound(row, context.steps);
  const waiting = row.state === 'submitted' ? round.find((s) => s.position === row.step) : null;
  const sentBack =
    row.state === 'sent_back' ? round.find((s) => s.decision === 'sent_back') : undefined;
  return {
    id: row.id,
    purpose: row.purpose,
    amountMinor: row.amountMinor,
    currency: row.currency,
    spentOn: row.spentOn,
    state: row.state,
    requester: personOf(context.names, row.requesterId),
    round: row.round,
    waitingOn:
      waiting && row.waitingSince
        ? {
            seatName: waiting.seatName,
            since: row.waitingSince,
            holderName: deciderShown(context.holders, row, round, waiting)?.name ?? null,
          }
        : null,
    sentBackReason: sentBack?.reason ?? null,
    receiptCount: context.counts.get(row.id) ?? 0,
    budgetLine: row.budgetLineId ? (context.lines.get(row.budgetLineId) ?? null) : null,
    submittedAt: row.submittedAt,
    approvedAt: row.approvedAt,
    paidOn: row.paidOn,
    withdrawnAt: row.withdrawnAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** A receipt as the API shows it; its URL is an API route, never a storage location. */
export function receiptView(row: typeof reimbursementReceipts.$inferSelect) {
  return {
    id: row.id,
    contentType: row.contentType,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    name: row.name,
    createdAt: row.createdAt,
    url: `/workspaces/${row.workspaceId}/reimbursements/${row.requestId}/receipts/${row.id}`,
  };
}

/** One request as its page shows it, with what `reader` may do now. */
export async function requestDetail(
  db: Executor,
  workspaceId: string,
  row: RequestRow,
  reader: Reader,
  today: string,
) {
  const [context, receipts] = await Promise.all([
    contextOf(db, workspaceId, [row], today),
    db
      .select()
      .from(reimbursementReceipts)
      .where(
        and(
          eq(reimbursementReceipts.workspaceId, workspaceId),
          eq(reimbursementReceipts.requestId, row.id),
        ),
      )
      .orderBy(asc(reimbursementReceipts.createdAt), asc(reimbursementReceipts.id)),
  ]);
  const round = latestRound(row, context.steps);
  const own = row.requesterId === reader.userId;
  const deciding = { row, round, holders: context.holders, reader };
  return {
    ...summaryOf(row, context),
    steps: round.map((step) => ({
      position: step.position,
      seatId: step.seatId,
      seatName: step.seatName,
      decision: step.decision,
      decidedBy: step.decidedBy ? personOf(context.names, step.decidedBy) : null,
      decidedAt: step.decidedAt,
      reason: step.reason,
      holder:
        row.state === 'submitted' && step.position === row.step
          ? deciderShown(context.holders, row, round, step)
          : null,
    })),
    receipts: receipts.map(receiptView),
    may: {
      edit: own && requesterMayEdit(row.state),
      submit: own && requesterMayEdit(row.state) && receipts.length > 0,
      withdraw: own && requesterMayWithdraw(row.state),
      decide: mayDecide(deciding) !== null,
      pay: mayPay(deciding) !== null,
      setBudgetLine: mayPutOnLine(row, context.steps, reader),
    },
  };
}

/** The requests in one view, newest first, filtered, each as a list shows it. */
export async function requestList(
  db: Executor,
  workspaceId: string,
  asked: { view: ListView; filters: ListFilters; reader: Reader; today: string },
) {
  const { view, filters, reader, today } = asked;
  const r = reimbursementRequests;
  const rows = await db
    .select()
    .from(r)
    .where(
      and(
        eq(r.workspaceId, workspaceId),
        view === 'mine' ? eq(r.requesterId, reader.userId) : readableBy(reader),
        view === 'queue' ? eq(r.state, 'submitted') : undefined,
        filters.state ? eq(r.state, filters.state) : undefined,
        filters.from ? gte(r.spentOn, filters.from) : undefined,
        filters.to ? lte(r.spentOn, filters.to) : undefined,
      ),
    )
    .orderBy(desc(r.createdAt), desc(r.id))
    .limit(REIMBURSEMENT_LIST_MAX);
  const context = await contextOf(db, workspaceId, rows, today);
  const shown =
    view === 'queue'
      ? rows.filter(
          (row) =>
            mayDecide({
              row,
              round: latestRound(row, context.steps),
              holders: context.holders,
              reader,
            }) !== null,
        )
      : rows;
  return shown.map((row) => summaryOf(row, context));
}

const dayOf = (at: Date | null) => (at ? at.toISOString().slice(0, 10) : null);

/** The approved and paid requests `reader` may read, filtered, as CSV rows, oldest spent first. */
export async function csvRows(
  db: Executor,
  workspaceId: string,
  asked: { filters: ListFilters; reader: Reader; today: string },
): Promise<ReimbursementCsvRow[]> {
  const { filters, reader, today } = asked;
  const r = reimbursementRequests;
  const states = filters.state
    ? [filters.state].filter((s) => s === 'approved' || s === 'paid')
    : ['approved' as const, 'paid' as const];
  if (states.length === 0) return [];
  const rows = await db
    .select()
    .from(r)
    .where(
      and(
        eq(r.workspaceId, workspaceId),
        readableBy(reader),
        inArray(r.state, states),
        filters.from ? gte(r.spentOn, filters.from) : undefined,
        filters.to ? lte(r.spentOn, filters.to) : undefined,
      ),
    )
    .orderBy(asc(r.spentOn), asc(r.createdAt), asc(r.id))
    .limit(REIMBURSEMENT_LIST_MAX);
  const context = await contextOf(db, workspaceId, rows, today);
  const nameOr = (id: string | null) => (id ? context.names.get(id) : undefined) ?? 'Deleted user';
  return rows.map((row) => ({
    spentOn: row.spentOn,
    purpose: row.purpose,
    amountMinor: row.amountMinor,
    currency: row.currency,
    state: row.state,
    requesterName: nameOr(row.requesterId),
    submittedOn: dayOf(row.submittedAt),
    approvedOn: dayOf(row.approvedAt),
    paidOn: row.paidOn,
    approvers: latestRound(row, context.steps)
      .filter((step) => step.decision === 'approved')
      .map((step) => ({ seatName: step.seatName, name: nameOr(step.decidedBy) })),
  }));
}

/** The seats in use here, by id, with their names. */
async function seatsInUse(db: Executor, workspaceId: string) {
  return db
    .select({ id: seats.id, name: seats.name })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)))
    .orderBy(asc(seats.name));
}

/**
 * The approving seats in order, as saved, less any archived since; the
 * default chain (Treasurer, then President) where none were saved.
 */
export async function chainOf(db: Executor, workspaceId: string) {
  const [inUse, saved] = await Promise.all([
    seatsInUse(db, workspaceId),
    db
      .select({ seatId: reimbursementApprovers.seatId })
      .from(reimbursementApprovers)
      .where(eq(reimbursementApprovers.workspaceId, workspaceId))
      .orderBy(asc(reimbursementApprovers.position)),
  ]);
  const byId = new Map(inUse.map((seat) => [seat.id, seat]));
  const isDefault = saved.length === 0;
  const ids = isDefault ? defaultChain(inUse) : saved.map((row) => row.seatId);
  const chain = ids.flatMap((id) => {
    const seat = byId.get(id);
    return seat ? [seat] : [];
  });
  return { chain, isDefault };
}

/** The currency a request starts in here, and a new budget counts in. */
export async function currencyOf(db: Executor, workspaceId: string) {
  const [row] = await db
    .select({ currency: reimbursementSettings.currency })
    .from(reimbursementSettings)
    .where(eq(reimbursementSettings.workspaceId, workspaceId));
  return (row?.currency ?? REIMBURSEMENT_DEFAULT_CURRENCY) as ReimbursementCurrency;
}

/** The chain and currency as the settings show them, each seat with who holds it today. */
export async function settingsView(db: Executor, workspaceId: string, today: string) {
  const [{ chain, isDefault }, currency, holders] = await Promise.all([
    chainOf(db, workspaceId),
    currencyOf(db, workspaceId),
    seatHolders(db, workspaceId, today),
  ]);
  return {
    chain: chain.map((seat) => ({
      seatId: seat.id,
      name: seat.name,
      holder: holderPerson(holders, seat.id),
    })),
    isDefault,
    currency,
  };
}
