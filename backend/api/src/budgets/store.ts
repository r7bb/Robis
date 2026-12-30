import {
  budgetLines,
  budgets,
  duesMarks,
  duesPeriods,
  type Executor,
  reimbursementRequests,
} from '@robis/database';
import {
  BUDGET_REQUESTS_MAX,
  type BudgetTotals,
  budgetTotals,
  isUuid,
  type LineFigures,
} from '@robis/shared';
import { and, asc, between, count, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { payingSeatOf } from '../dues/store.ts';
import { ApiError } from '../errors.ts';

/**
 * Term budgets read for the API (organization mode): each budget with its
 * lines and what counts against them. A spending line counts the
 * reimbursement requests put on it in the budget's currency: approved and
 * not yet paid (committed), paid, and submitted but not decided
 * (waiting); a request in another currency is only counted as one. An
 * income line linked to a dues period counts its paid marks times the
 * period's amount, in the same currency only. The owners and admins also
 * read which requests count where, and the approved and paid ones within
 * the budget's days that count nowhere yet. Every query is held to the
 * workspace.
 */

export type BudgetRow = typeof budgets.$inferSelect;
export type LineRow = typeof budgetLines.$inferSelect;

/** Who is reading: whether they keep the budgets (an owner or admin). */
export type BudgetReader = { mayKeep: boolean };

/** The states a request counts in on its line: waiting, committed or paid. */
const COUNTED_STATES = ['submitted', 'approved', 'paid'] as const;
/** The states a request waits for a line in: decided, so the money is spoken for. */
const SPENT_STATES = ['approved', 'paid'] as const;

/** This workspace's budget, or a 404; locked when asked. */
export async function budgetIn(
  db: Executor,
  workspaceId: string,
  budgetId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<BudgetRow> {
  if (!isUuid(budgetId)) throw ApiError.notFound('Budget not found');
  const query = db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Budget not found');
  return row;
}

/** The lines of these budgets, each budget's in order. */
async function linesOf(db: Executor, workspaceId: string, budgetIds: readonly string[]) {
  if (budgetIds.length === 0) return [];
  return db
    .select()
    .from(budgetLines)
    .where(
      and(eq(budgetLines.workspaceId, workspaceId), inArray(budgetLines.budgetId, [...budgetIds])),
    )
    .orderBy(asc(budgetLines.budgetId), asc(budgetLines.position));
}

/**
 * A spending line of a budget in use here, for a request to count
 * against; refused (400) for anything else: another workspace's line, an
 * income line, or one of an archived budget. Its budget is locked against
 * an archive or a delete in the moment between.
 */
export async function lineToCount(db: Executor, workspaceId: string, lineId: string) {
  const [row] = await db
    .select({ id: budgetLines.id, name: budgetLines.name, budgetName: budgets.name })
    .from(budgetLines)
    .innerJoin(
      budgets,
      and(eq(budgets.id, budgetLines.budgetId), eq(budgets.workspaceId, budgetLines.workspaceId)),
    )
    .where(
      and(
        eq(budgetLines.id, lineId),
        eq(budgetLines.workspaceId, workspaceId),
        eq(budgetLines.kind, 'spending'),
        isNull(budgets.archivedAt),
      ),
    )
    .for('share');
  if (!row) throw ApiError.badRequest('Pick a spending line of a budget in use', 'line_unknown');
  return row;
}

type Sums = { committed: number; paid: number; waiting: number; other: number };

const NOTHING: Sums = { committed: 0, paid: 0, waiting: 0, other: 0 };

/** A line's sums with one group of its requests added: by state, or by number in another currency. */
function added(
  sum: Sums,
  group: { state: string; total: number | string; n: number },
  counted: boolean,
): Sums {
  if (!counted) return { ...sum, other: sum.other + group.n };
  const total = Number(group.total);
  return {
    ...sum,
    committed: sum.committed + (group.state === 'approved' ? total : 0),
    paid: sum.paid + (group.state === 'paid' ? total : 0),
    waiting: sum.waiting + (group.state === 'submitted' ? total : 0),
  };
}

/** What the requests on these lines add up to, by line, in each line's budget's currency. */
async function sumsOn(
  db: Executor,
  workspaceId: string,
  lines: readonly LineRow[],
  currencyOf: ReadonlyMap<string, string>,
) {
  const sums = new Map<string, Sums>();
  if (lines.length === 0) return sums;
  const r = reimbursementRequests;
  const rows = await db
    .select({
      lineId: r.budgetLineId,
      currency: r.currency,
      state: r.state,
      total: sql<number>`coalesce(sum(${r.amountMinor}), 0)::bigint`,
      n: count(),
    })
    .from(r)
    .where(
      and(
        eq(r.workspaceId, workspaceId),
        inArray(
          r.budgetLineId,
          lines.map((line) => line.id),
        ),
        inArray(r.state, [...COUNTED_STATES]),
      ),
    )
    .groupBy(r.budgetLineId, r.currency, r.state);
  const budgetOf = new Map(lines.map((line) => [line.id, line.budgetId]));
  for (const row of rows) {
    if (!row.lineId) continue;
    const counted = currencyOf.get(budgetOf.get(row.lineId) ?? '') === row.currency;
    sums.set(row.lineId, added(sums.get(row.lineId) ?? NOTHING, row, counted));
  }
  return sums;
}

type Dues = {
  periodId: string;
  name: string;
  currency: BudgetRow['currency'];
  amountMinor: number;
  paidCount: number;
};

/** The dues periods these lines collect, with how many paid each. */
async function duesOn(db: Executor, workspaceId: string, lines: readonly LineRow[]) {
  const ids = [...new Set(lines.flatMap((line) => (line.duesPeriodId ? [line.duesPeriodId] : [])))];
  if (ids.length === 0) return new Map<string, Dues>();
  const paid = db
    .select({ periodId: duesMarks.periodId, n: count().as('n') })
    .from(duesMarks)
    .where(
      and(
        eq(duesMarks.workspaceId, workspaceId),
        inArray(duesMarks.periodId, ids),
        eq(duesMarks.status, 'paid'),
      ),
    )
    .groupBy(duesMarks.periodId)
    .as('paid');
  const rows = await db
    .select({
      periodId: duesPeriods.id,
      name: duesPeriods.name,
      currency: duesPeriods.currency,
      amountMinor: duesPeriods.amountMinor,
      paidCount: sql<number>`coalesce(${paid.n}, 0)::int`,
    })
    .from(duesPeriods)
    .leftJoin(paid, eq(paid.periodId, duesPeriods.id))
    .where(and(eq(duesPeriods.workspaceId, workspaceId), inArray(duesPeriods.id, ids)));
  return new Map(rows.map((row) => [row.periodId, row]));
}

/** What a budget page needs of its lines' counts, read in a couple of queries. */
async function countsOf(db: Executor, workspaceId: string, rows: readonly BudgetRow[]) {
  const lines = await linesOf(
    db,
    workspaceId,
    rows.map((row) => row.id),
  );
  const currencyOf = new Map(rows.map((row) => [row.id, row.currency]));
  const [sums, dues] = await Promise.all([
    sumsOn(db, workspaceId, lines, currencyOf),
    duesOn(db, workspaceId, lines),
  ]);
  return { lines, sums, dues, currencyOf };
}

type Counts = Awaited<ReturnType<typeof countsOf>>;

/** One line as every reader sees it, without the requests on it. */
function lineView(line: LineRow, counts: Counts) {
  const sum = counts.sums.get(line.id) ?? NOTHING;
  const period = line.duesPeriodId ? counts.dues.get(line.duesPeriodId) : undefined;
  const sameCurrency = period?.currency === counts.currencyOf.get(line.budgetId);
  return {
    id: line.id,
    name: line.name,
    kind: line.kind,
    plannedMinor: line.plannedMinor,
    committedMinor: sum.committed,
    paidMinor: sum.paid,
    waitingMinor: sum.waiting,
    otherCurrency: sum.other,
    dues: period
      ? {
          periodId: period.periodId,
          name: period.name,
          currency: period.currency,
          paidCount: period.paidCount,
          collectedMinor: sameCurrency ? period.paidCount * period.amountMinor : null,
        }
      : null,
  };
}

type LineView = ReturnType<typeof lineView>;

/** A budget's totals from its lines as shown, and the requests not counted for their currency. */
function totalsOf(lines: readonly LineView[]): BudgetTotals & { otherCurrency: number } {
  const figures: LineFigures[] = lines.map((line) => ({
    kind: line.kind,
    plannedMinor: line.plannedMinor,
    committedMinor: line.committedMinor,
    paidMinor: line.paidMinor,
    waitingMinor: line.waitingMinor,
    collectedMinor: line.dues?.collectedMinor ?? null,
  }));
  return {
    ...budgetTotals(figures),
    otherCurrency: lines.reduce((total, line) => total + line.otherCurrency, 0),
  };
}

const summaryOf = (row: BudgetRow, lines: readonly LineView[]) => ({
  id: row.id,
  name: row.name,
  startsOn: row.startsOn,
  endsOn: row.endsOn,
  currency: row.currency,
  archivedAt: row.archivedAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  totals: totalsOf(lines),
});

/** The budgets, in use first, then newest first, each with its totals. */
export async function budgetList(db: Executor, workspaceId: string) {
  const rows = await db
    .select()
    .from(budgets)
    .where(eq(budgets.workspaceId, workspaceId))
    .orderBy(
      sql`${budgets.archivedAt} is not null`,
      desc(budgets.startsOn),
      desc(budgets.createdAt),
    );
  const counts = await countsOf(db, workspaceId, rows);
  return rows.map((row) =>
    summaryOf(
      row,
      counts.lines.filter((line) => line.budgetId === row.id).map((line) => lineView(line, counts)),
    ),
  );
}

type Counted = {
  id: string;
  purpose: string;
  amountMinor: number;
  currency: BudgetRow['currency'];
  state: (typeof reimbursementRequests.$inferSelect)['state'];
  spentOn: string;
};

const countedColumns = {
  id: reimbursementRequests.id,
  purpose: reimbursementRequests.purpose,
  amountMinor: reimbursementRequests.amountMinor,
  currency: reimbursementRequests.currency,
  state: reimbursementRequests.state,
  spentOn: reimbursementRequests.spentOn,
};

/**
 * For a keeper: the requests counted on these lines, by line, newest spent
 * first, at most BUDGET_REQUESTS_MAX on each line, so a busy line never
 * crowds the others out of the list.
 */
async function requestsOn(db: Executor, workspaceId: string, lineIds: readonly string[]) {
  const byLine = new Map<string, Counted[]>();
  if (lineIds.length === 0) return byLine;
  const r = reimbursementRequests;
  const ranked = db
    .select({
      ...countedColumns,
      lineId: r.budgetLineId,
      createdAt: r.createdAt,
      rank: sql<number>`row_number() over (partition by ${r.budgetLineId} order by ${r.spentOn} desc, ${r.createdAt} desc)`.as(
        'rank',
      ),
    })
    .from(r)
    .where(
      and(
        eq(r.workspaceId, workspaceId),
        inArray(r.budgetLineId, [...lineIds]),
        inArray(r.state, [...COUNTED_STATES]),
      ),
    )
    .as('ranked');
  const rows = await db
    .select({
      id: ranked.id,
      purpose: ranked.purpose,
      amountMinor: ranked.amountMinor,
      currency: ranked.currency,
      state: ranked.state,
      spentOn: ranked.spentOn,
      lineId: ranked.lineId,
    })
    .from(ranked)
    .where(lte(ranked.rank, BUDGET_REQUESTS_MAX))
    .orderBy(desc(ranked.spentOn), desc(ranked.createdAt));
  for (const { lineId, ...row } of rows) {
    if (lineId) byLine.set(lineId, [...(byLine.get(lineId) ?? []), row]);
  }
  return byLine;
}

/** For a keeper: approved and paid requests spent within the budget's days on no line yet. */
async function unassignedIn(db: Executor, row: BudgetRow) {
  const r = reimbursementRequests;
  const where = and(
    eq(r.workspaceId, row.workspaceId),
    isNull(r.budgetLineId),
    inArray(r.state, [...SPENT_STATES]),
    between(r.spentOn, row.startsOn, row.endsOn),
  );
  const [requests, [total]] = await Promise.all([
    db
      .select(countedColumns)
      .from(r)
      .where(where)
      .orderBy(desc(r.spentOn), desc(r.createdAt))
      .limit(BUDGET_REQUESTS_MAX),
    db.select({ n: count() }).from(r).where(where),
  ]);
  return { count: total?.n ?? 0, requests };
}

/** One budget as its page shows it to `reader`. */
export async function budgetView(
  db: Executor,
  workspaceId: string,
  row: BudgetRow,
  reader: BudgetReader,
) {
  const counts = await countsOf(db, workspaceId, [row]);
  const views = counts.lines.map((line) => lineView(line, counts));
  const [requests, unassigned] = reader.mayKeep
    ? await Promise.all([
        requestsOn(
          db,
          workspaceId,
          counts.lines.map((line) => line.id),
        ),
        unassignedIn(db, row),
      ])
    : [null, null];
  return {
    ...summaryOf(row, views),
    lines: views.map((line) => ({
      ...line,
      requests: requests ? (requests.get(line.id) ?? []) : null,
    })),
    unassigned,
  };
}

/** The spending lines of the budgets in use, by budget, newest first, for a request's picker. */
export async function linesToPick(db: Executor, workspaceId: string) {
  const rows = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.workspaceId, workspaceId), isNull(budgets.archivedAt)))
    .orderBy(desc(budgets.startsOn), desc(budgets.createdAt));
  const lines = await linesOf(
    db,
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    currency: row.currency,
    lines: lines
      .filter((line) => line.budgetId === row.id && line.kind === 'spending')
      .map((line) => ({ id: line.id, name: line.name })),
  }));
}

/**
 * For a seat's handover checklist: the budgets in use by name, earliest
 * term first, when `seatId` is the paying seat; none for any other seat.
 * Names only, as every member already reads them.
 */
export async function budgetsToHandOn(
  db: Executor,
  workspaceId: string,
  seatId: string,
): Promise<string[]> {
  if ((await payingSeatOf(db, workspaceId))?.id !== seatId) return [];
  const rows = await db
    .select({ name: budgets.name })
    .from(budgets)
    .where(and(eq(budgets.workspaceId, workspaceId), isNull(budgets.archivedAt)))
    .orderBy(asc(budgets.startsOn), asc(budgets.createdAt), asc(budgets.id));
  return rows.map((row) => row.name);
}

/** Budgets a welcome brief shows at most. */
const BRIEF_BUDGETS_MAX = 3;

/**
 * For the welcome brief: the budgets in use whose days take in `today`,
 * earliest first, each with its totals only, as every member reads them.
 */
export async function budgetsForBrief(db: Executor, workspaceId: string, today: string) {
  const all = await budgetList(db, workspaceId);
  return all
    .filter((one) => one.archivedAt === null && one.startsOn <= today && today <= one.endsOn)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name))
    .slice(0, BRIEF_BUDGETS_MAX)
    .map((one) => ({
      id: one.id,
      name: one.name,
      startsOn: one.startsOn,
      endsOn: one.endsOn,
      currency: one.currency,
      plannedSpendingMinor: one.totals.plannedSpendingMinor,
      remainingMinor: one.totals.remainingMinor,
      plannedIncomeMinor: one.totals.plannedIncomeMinor,
      collectedMinor: one.totals.collectedMinor,
    }));
}
