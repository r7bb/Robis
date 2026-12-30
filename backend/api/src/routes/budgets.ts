import { type Database, publishEvent, type Tx } from '@robis/database';
import { can, contracts } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { budgetIn, budgetList, budgetView, linesToPick } from '../budgets/store.ts';
import {
  type BudgetInput,
  createBudget,
  deleteBudget,
  setArchived,
  updateBudget,
} from '../budgets/write.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { currencyOf } from '../reimbursements/store.ts';

/** Budget changes one person makes in a minute: plenty to set up a year's terms at a sitting. */
const WRITES_PER_MINUTE = 60;

/** Reads of the budgets one person makes in a minute: far more than open pages refresh. */
const READS_PER_MINUTE = 120;

/**
 * Term budgets (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor are
 * these (`requireSeats`, 404). Every member reads the budgets, their lines
 * and totals; the owners and admins (`seat:manage`, never an agent) make,
 * change, archive, bring back and delete them, and alone read which
 * requests count on which line (403 for anyone else's writes).
 */
export async function budgetRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'budgets', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const readLimited = rateLimit({
    name: 'budgets-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const member = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const reading = [...member, readLimited];
  const writing = [...member, limited];

  /** Whether the reader keeps the budgets: an owner or admin, never an agent. */
  function keeps(request: FastifyRequest) {
    const { role } = currentMembership(request);
    return can(role, 'seat:manage') && currentUser(request).kind !== 'agent';
  }

  /** The keeper acting, or a 403 for anyone else. */
  function keeper(request: FastifyRequest) {
    if (!keeps(request)) throw ApiError.forbidden('Only an owner or admin may change budgets');
    return { ...auditActor(request), id: currentUser(request).id };
  }

  /** Tell open pages, with no actor and no ids, to read the budgets again. */
  const tell = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'budgets.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: null,
    });

  /** Run a write, tell open pages, and answer with the budget as it now stands. */
  async function changed(request: FastifyRequest, run: (tx: Tx) => Promise<{ id: string }>) {
    const { workspaceId } = currentMembership(request);
    const after = await db.transaction(run);
    await tell(request);
    const row = await budgetIn(db, workspaceId, after.id);
    return { budget: await budgetView(db, workspaceId, row, { mayKeep: true }) };
  }

  serve(app, contracts['budgets.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const [budgets, currency] = await Promise.all([
      budgetList(db, workspaceId),
      currencyOf(db, workspaceId),
    ]);
    return { budgets, mayKeep: keeps(request), currency };
  });

  serve(app, contracts['budgets.lines'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return { budgets: await linesToPick(db, workspaceId) };
  });

  serve(
    app,
    contracts['budgets.get'],
    { preHandler: reading },
    async (request, { params: { budgetId } }) => {
      const { workspaceId } = currentMembership(request);
      const mayKeep = keeps(request);
      const row = await budgetIn(db, workspaceId, budgetId);
      return { budget: await budgetView(db, workspaceId, row, { mayKeep }), mayKeep };
    },
  );

  serve(app, contracts['budgets.create'], { preHandler: writing }, async (request, { body }) => {
    const actor = keeper(request);
    const { workspaceId } = currentMembership(request);
    const currency = await currencyOf(db, workspaceId);
    return changed(request, (tx) =>
      createBudget(tx, actor, { workspaceId, input: budgetInputOf(body), currency }),
    );
  });

  serve(
    app,
    contracts['budgets.update'],
    { preHandler: writing },
    async (request, { params: { budgetId }, body }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      return changed(request, (tx) =>
        updateBudget(tx, actor, { workspaceId, budgetId, input: budgetInputOf(body) }),
      );
    },
  );

  for (const [name, archived] of [
    ['budgets.archive', true],
    ['budgets.unarchive', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: writing },
      async (request, { params: { budgetId } }) => {
        const actor = keeper(request);
        const { workspaceId } = currentMembership(request);
        return changed(request, (tx) =>
          setArchived(tx, actor, { workspaceId, budgetId, archived }),
        );
      },
    );
  }

  serve(
    app,
    contracts['budgets.delete'],
    { preHandler: writing },
    async (request, { params: { budgetId } }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) => deleteBudget(tx, actor, { workspaceId, budgetId }));
      await tell(request);
      return undefined;
    },
  );
}

type BudgetBody = {
  name: string;
  startsOn: string;
  endsOn: string;
  lines: readonly {
    id?: string;
    name: string;
    kind: 'spending' | 'income';
    plannedMinor: number;
    duesPeriodId?: string | null;
  }[];
};

/** A budget as the writes keep it: every line with its dues period or none. */
function budgetInputOf(body: BudgetBody): BudgetInput {
  return {
    name: body.name,
    startsOn: body.startsOn,
    endsOn: body.endsOn,
    lines: body.lines.map((line) => ({
      ...(line.id === undefined ? {} : { id: line.id }),
      name: line.name,
      kind: line.kind,
      plannedMinor: line.plannedMinor,
      duesPeriodId: line.duesPeriodId ?? null,
    })),
  };
}
