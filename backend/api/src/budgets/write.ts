import {
  type AuditActor,
  budgetLines,
  budgets,
  duesPeriods,
  holdLock,
  recordAudit,
  reimbursementRequests,
  type Tx,
} from '@robis/database';
import { BUDGETS_MAX, type BudgetLineKind, type ReimbursementCurrency } from '@robis/shared';
import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type BudgetRow, budgetIn, type LineRow } from './store.ts';

/**
 * An owner's or admin's writes to term budgets (organization mode), each
 * inside the caller's transaction: make one, change it and its lines,
 * archive it and bring it back, and delete one no request counts against.
 * The routes check who may; these keep the rules: at most BUDGETS_MAX in
 * use, an archived budget left as it was, and a dues period only of this
 * workspace. Each is an audit event (`budget.*`) with the budget's name
 * and days only: a budget names a plan, never a person.
 */

type Actor = AuditActor & { id: string };

export type LineInput = {
  /** On an edit, the line being kept. */
  id?: string;
  name: string;
  kind: BudgetLineKind;
  plannedMinor: number;
  duesPeriodId: string | null;
};

export type BudgetInput = {
  name: string;
  startsOn: string;
  endsOn: string;
  lines: readonly LineInput[];
};

type Keeping = { workspaceId: string; budgetId: string };

async function audit(tx: Tx, actor: Actor, budget: BudgetRow, eventType: string) {
  await recordAudit(tx, actor, {
    workspaceId: budget.workspaceId,
    entityType: 'budget',
    entityId: budget.id,
    eventType,
    payload: { name: budget.name, startsOn: budget.startsOn, endsOn: budget.endsOn },
  });
}

function assertInUse(budget: BudgetRow) {
  if (budget.archivedAt) {
    throw ApiError.conflict('An archived budget stays as it was: bring it back first', 'archived');
  }
}

/**
 * At most BUDGETS_MAX budgets in use at once, so the page never runs long.
 * Counted under a lock on the workspace's budgets, so two made at once
 * cannot both slip past.
 */
async function assertRoomForBudget(tx: Tx, workspaceId: string) {
  await holdLock(tx, `budgets:${workspaceId}`);
  const [row] = await tx
    .select({ n: count() })
    .from(budgets)
    .where(and(eq(budgets.workspaceId, workspaceId), isNull(budgets.archivedAt)));
  if ((row?.n ?? 0) >= BUDGETS_MAX) {
    throw ApiError.conflict(
      `A workspace keeps at most ${BUDGETS_MAX} budgets in use: archive one first`,
      'too_many',
    );
  }
}

/**
 * Every dues period the lines name is this workspace's, and each is named
 * by one line at most, so a budget never counts the same dues twice;
 * refused (400) otherwise.
 */
async function assertDuesHere(tx: Tx, workspaceId: string, lines: readonly LineInput[]) {
  const named = lines.flatMap((line) => (line.duesPeriodId ? [line.duesPeriodId] : []));
  const ids = [...new Set(named)];
  if (ids.length !== named.length) {
    throw ApiError.badRequest('Link each dues period to one line only', 'dues_period_twice');
  }
  if (ids.length === 0) return;
  const found = await tx
    .select({ id: duesPeriods.id })
    .from(duesPeriods)
    .where(and(eq(duesPeriods.workspaceId, workspaceId), inArray(duesPeriods.id, ids)));
  if (found.length !== ids.length) {
    throw ApiError.badRequest('Pick a dues period of this workspace', 'dues_period_unknown');
  }
}

/** A line's columns from what was asked, at its place in the list. */
const lineValues = (line: LineInput, position: number) => ({
  position,
  name: line.name,
  kind: line.kind,
  plannedMinor: line.plannedMinor,
  duesPeriodId: line.kind === 'income' ? line.duesPeriodId : null,
});

/** Make a budget with its lines, in the order given, in the workspace's reimbursement currency. */
export async function createBudget(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; input: BudgetInput; currency: ReimbursementCurrency },
) {
  const { workspaceId, input } = asked;
  await assertRoomForBudget(tx, workspaceId);
  await assertDuesHere(tx, workspaceId, input.lines);
  const [made] = await tx
    .insert(budgets)
    .values({
      workspaceId,
      name: input.name,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      currency: asked.currency,
      createdBy: actor.id,
    })
    .returning();
  await tx.insert(budgetLines).values(
    input.lines.map((line, position) => ({
      workspaceId,
      budgetId: made!.id,
      ...lineValues(line, position),
    })),
  );
  await audit(tx, actor, made!, 'budget.created');
  return made!;
}

/**
 * Which of the budget's lines the edit keeps and drops, refused when it
 * names a line twice or one not on the budget, or turns a line requests
 * count against into income.
 */
async function planLines(
  tx: Tx,
  workspaceId: string,
  existing: readonly LineRow[],
  asked: readonly LineInput[],
) {
  const byId = new Map(existing.map((line) => [line.id, line]));
  const keptIds = asked.flatMap((line) => (line.id ? [line.id] : []));
  if (new Set(keptIds).size !== keptIds.length) {
    throw ApiError.badRequest('Each line appears once', 'duplicate_line');
  }
  if (keptIds.some((id) => !byId.has(id))) throw ApiError.notFound('Line not found');
  const toIncome = asked.flatMap((line) =>
    line.id && line.kind === 'income' && byId.get(line.id)?.kind === 'spending' ? [line.id] : [],
  );
  if (toIncome.length > 0) {
    const [used] = await tx
      .select({ id: reimbursementRequests.id })
      .from(reimbursementRequests)
      .where(
        and(
          eq(reimbursementRequests.workspaceId, workspaceId),
          inArray(reimbursementRequests.budgetLineId, toIncome),
        ),
      )
      .limit(1);
    if (used) {
      throw ApiError.conflict(
        'Requests count against a line you made income: keep it spending, or move them first',
        'line_in_use',
      );
    }
  }
  return { dropped: existing.filter((line) => !keptIds.includes(line.id)) };
}

/**
 * Change a budget in use and its lines. A line left out is removed; the
 * requests on it count against no line from then on.
 */
export async function updateBudget(tx: Tx, actor: Actor, asked: Keeping & { input: BudgetInput }) {
  const { workspaceId, input } = asked;
  const budget = await budgetIn(tx, workspaceId, asked.budgetId, { lock: true });
  assertInUse(budget);
  await assertDuesHere(tx, workspaceId, input.lines);
  const existing = await tx
    .select()
    .from(budgetLines)
    .where(and(eq(budgetLines.workspaceId, workspaceId), eq(budgetLines.budgetId, budget.id)))
    .orderBy(asc(budgetLines.id))
    .for('update');
  const { dropped } = await planLines(tx, workspaceId, existing, input.lines);
  if (dropped.length > 0) {
    await tx.delete(budgetLines).where(
      and(
        eq(budgetLines.workspaceId, workspaceId),
        inArray(
          budgetLines.id,
          dropped.map((line) => line.id),
        ),
      ),
    );
  }
  const [after] = await tx
    .update(budgets)
    .set({
      name: input.name,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      updatedAt: new Date(),
    })
    .where(and(eq(budgets.id, budget.id), eq(budgets.workspaceId, workspaceId)))
    .returning();
  for (const [position, line] of input.lines.entries()) {
    if (!line.id) {
      await tx
        .insert(budgetLines)
        .values({ workspaceId, budgetId: budget.id, ...lineValues(line, position) });
      continue;
    }
    await tx
      .update(budgetLines)
      .set({ ...lineValues(line, position), updatedAt: new Date() })
      .where(and(eq(budgetLines.id, line.id), eq(budgetLines.workspaceId, workspaceId)));
  }
  await audit(tx, actor, after!, 'budget.updated');
  return after!;
}

/** Archive a budget, or bring it back within the limit. The same again changes nothing. */
export async function setArchived(tx: Tx, actor: Actor, asked: Keeping & { archived: boolean }) {
  const budget = await budgetIn(tx, asked.workspaceId, asked.budgetId, { lock: true });
  if ((budget.archivedAt !== null) === asked.archived) return budget;
  if (!asked.archived) await assertRoomForBudget(tx, asked.workspaceId);
  const now = new Date();
  const [after] = await tx
    .update(budgets)
    .set({ archivedAt: asked.archived ? now : null, updatedAt: now })
    .where(and(eq(budgets.id, budget.id), eq(budgets.workspaceId, asked.workspaceId)))
    .returning();
  await audit(tx, actor, after!, asked.archived ? 'budget.archived' : 'budget.unarchived');
  return after!;
}

/**
 * Delete a budget no reimbursement request counts against. One with
 * requests on its lines stays, to be archived: the record of what they
 * counted against is kept.
 */
export async function deleteBudget(tx: Tx, actor: Actor, asked: Keeping) {
  const budget = await budgetIn(tx, asked.workspaceId, asked.budgetId, { lock: true });
  const lines = tx
    .select({ id: budgetLines.id })
    .from(budgetLines)
    .where(
      and(eq(budgetLines.workspaceId, asked.workspaceId), eq(budgetLines.budgetId, budget.id)),
    );
  const [used] = await tx
    .select({ id: reimbursementRequests.id })
    .from(reimbursementRequests)
    .where(
      and(
        eq(reimbursementRequests.workspaceId, asked.workspaceId),
        inArray(reimbursementRequests.budgetLineId, lines),
      ),
    )
    .limit(1);
  if (used) {
    throw ApiError.conflict('Requests count against this budget: archive it instead', 'in_use');
  }
  await tx
    .delete(budgets)
    .where(and(eq(budgets.id, budget.id), eq(budgets.workspaceId, asked.workspaceId)));
  await audit(tx, actor, budget, 'budget.deleted');
}
