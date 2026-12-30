import { type Database, publishEvent } from '@robis/database';
import { can, contracts, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { keeperOf, onePeriod, periodIn, periodList, rosterOf } from '../dues/store.ts';
import {
  archivePeriod,
  createPeriod,
  markMember,
  unmarkMember,
  updatePeriod,
} from '../dues/write.ts';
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

/** Dues changes one person makes in a minute: enough to mark a club's roster at a stall. */
const WRITES_PER_MINUTE = 120;

/**
 * The dues record (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor are
 * these (`requireSeats`, 404). The owners and admins, and whoever holds the
 * paying seat today, keep the record: they add periods, read rosters and
 * mark people. Everyone else reads only their own line, and is refused
 * (403) the rest. No money moves through Robis.
 */
export async function duesRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'dues', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const writing = [...reading, limited];

  /** Whether the reader keeps the record today, and the paying seat. */
  async function keeping(request: FastifyRequest) {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    const isAdmin = can(role, 'reimbursement:manage') && user.kind !== 'agent';
    return keeperOf(db, workspaceId, { userId: user.id, isAdmin }, seatToday());
  }

  /** The keeper acting, or a 403 for anyone else. */
  async function keeper(request: FastifyRequest) {
    if (!(await keeping(request)).mayKeep) {
      throw ApiError.forbidden('Only whoever keeps the dues record may do that');
    }
    return { ...auditActor(request), id: currentUser(request).id };
  }

  /**
   * Tell open budget pages, with no actor and no ids, that dues collected
   * on an income line may have moved: a mark, or a period's amount.
   */
  const budgetsMoved = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'budgets.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: null,
    });

  const shown = async (request: FastifyRequest, periodId: string) => {
    const { workspaceId } = currentMembership(request);
    const row = await periodIn(db, workspaceId, periodId);
    return {
      period: await onePeriod(db, workspaceId, row, {
        userId: currentUser(request).id,
        mayKeep: true,
      }),
    };
  };

  serve(app, contracts['dues.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const { mayKeep, payingSeat } = await keeping(request);
    return {
      periods: await periodList(db, workspaceId, { userId: currentUser(request).id, mayKeep }),
      mayKeep,
      payingSeat,
    };
  });

  serve(
    app,
    contracts['dues.roster'],
    { preHandler: reading },
    async (request, { params: { periodId } }) => {
      const { workspaceId } = currentMembership(request);
      await keeper(request);
      const { period } = await shown(request, periodId);
      return { period, roster: await rosterOf(db, workspaceId, period.id) };
    },
  );

  serve(app, contracts['dues.create'], { preHandler: writing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const actor = await keeper(request);
    const made = await db.transaction((tx) =>
      createPeriod(tx, actor, { workspaceId, input: body }),
    );
    return shown(request, made.id);
  });

  serve(
    app,
    contracts['dues.update'],
    { preHandler: writing },
    async (request, { params: { periodId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = await keeper(request);
      const after = await db.transaction((tx) =>
        updatePeriod(tx, actor, { workspaceId, periodId, input: body }),
      );
      await budgetsMoved(request);
      return shown(request, after.id);
    },
  );

  serve(
    app,
    contracts['dues.archive'],
    { preHandler: writing },
    async (request, { params: { periodId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = await keeper(request);
      const after = await db.transaction((tx) =>
        archivePeriod(tx, actor, { workspaceId, periodId }),
      );
      return shown(request, after.id);
    },
  );

  serve(
    app,
    contracts['dues.mark'],
    { preHandler: writing },
    async (request, { params: { periodId, memberId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = await keeper(request);
      await db.transaction((tx) =>
        markMember(tx, actor, {
          workspaceId,
          periodId,
          memberId,
          status: body.status,
          note: body.note ?? null,
        }),
      );
      await budgetsMoved(request);
      const [line] = await rosterOf(db, workspaceId, periodId, memberId);
      // Removed from the workspace in the moment between: not on the roster now.
      if (!line) throw ApiError.notFound('Not on this roster');
      return { line };
    },
  );

  serve(
    app,
    contracts['dues.unmark'],
    { preHandler: writing },
    async (request, { params: { periodId, memberId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = await keeper(request);
      await db.transaction((tx) => unmarkMember(tx, actor, { workspaceId, periodId, memberId }));
      await budgetsMoved(request);
      return undefined;
    },
  );
}
