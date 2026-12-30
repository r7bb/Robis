import { type Database, publishEvent } from '@robis/database';
import { can, contracts, reimbursementCsv, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { type Reader, type RequestRow, requestFor, seatsHeldBy } from '../reimbursements/access.ts';
import { csvRows, requestDetail, requestList, settingsView } from '../reimbursements/store.ts';
import {
  approveRequest,
  createRequest,
  markPaid,
  sendBackRequest,
  setBudgetLine,
  setSettings,
  submitRequest,
  updateRequest,
  withdrawRequest,
} from '../reimbursements/write.ts';

/** Request changes one person makes in a minute: far more than filing a week's receipts needs. */
const WRITES_PER_MINUTE = 30;

/** Whether the reader sets the chain and reads every request filed: an admin's or owner's, never an agent's. */
function mayManage(request: FastifyRequest) {
  return (
    can(currentMembership(request).role, 'reimbursement:manage') &&
    currentUser(request).kind !== 'agent'
  );
}

/**
 * Reimbursement requests (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor are
 * these (`requireSeats`, 404). Which request someone may read, change or
 * decide is checked on the request (`reimbursements/access.ts`); receipts
 * are `reimbursement-receipts.ts`.
 */
export async function reimbursementRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'reimbursements', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const writing = [...reading, limited];
  const managing = [
    requireAuth,
    requireMembership(db, 'reimbursement:manage'),
    requireSeats(db),
    limited,
  ];

  async function readerOf(request: FastifyRequest): Promise<Reader> {
    const { workspaceId } = currentMembership(request);
    const user = currentUser(request);
    return {
      userId: user.id,
      isAdmin: mayManage(request),
      heldSeatIds: await seatsHeldBy(db, workspaceId, user.id, seatToday()),
    };
  }

  const actorOf = (request: FastifyRequest) => ({
    ...auditActor(request),
    id: currentUser(request).id,
  });

  /**
   * Tell open budget pages, with no actor and no ids, that what counts
   * against a line may have moved: a request submitted, decided, paid,
   * withdrawn or put on a line.
   */
  const budgetsMoved = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'budgets.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: null,
    });

  /** A request as its page shows it, to whoever just read or changed it. */
  async function shown(request: FastifyRequest, row: RequestRow, reader: Reader) {
    const { workspaceId } = currentMembership(request);
    return { request: await requestDetail(db, workspaceId, row, reader, seatToday()) };
  }

  serve(
    app,
    contracts['reimbursements.list'],
    { preHandler: reading },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const { view, ...filters } = query;
      const reader = await readerOf(request);
      return {
        requests: await requestList(db, workspaceId, { view, filters, reader, today: seatToday() }),
        mayManage: mayManage(request),
      };
    },
  );

  serve(
    app,
    contracts['reimbursements.csv'],
    { preHandler: reading },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const rows = await csvRows(db, workspaceId, {
        filters: query,
        reader: await readerOf(request),
        today: seatToday(),
      });
      const span = [query.from, query.to].filter(Boolean).join('-to-');
      return {
        fileName: `reimbursements${span ? `-${span}` : ''}.csv`,
        csv: reimbursementCsv(rows),
      };
    },
  );

  serve(
    app,
    contracts['reimbursements.get'],
    { preHandler: reading },
    async (request, { params: { requestId } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      return shown(request, await requestFor(db, workspaceId, requestId, reader), reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.create'],
    { preHandler: writing },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const made = await db.transaction((tx) =>
        createRequest(tx, actorOf(request), { workspaceId, input: body, today: seatToday() }),
      );
      return shown(request, made, await readerOf(request));
    },
  );

  serve(
    app,
    contracts['reimbursements.update'],
    { preHandler: writing },
    async (request, { params: { requestId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        updateRequest(tx, actorOf(request), {
          workspaceId,
          requestId,
          input: body,
          reader,
          today: seatToday(),
        }),
      );
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.submit'],
    { preHandler: writing },
    async (request, { params: { requestId } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        submitRequest(tx, actorOf(request), { workspaceId, requestId, reader, today: seatToday() }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.approve'],
    { preHandler: writing },
    async (request, { params: { requestId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        approveRequest(tx, actorOf(request), {
          workspaceId,
          requestId,
          reader,
          today: seatToday(),
          seen: body,
        }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.sendBack'],
    { preHandler: writing },
    async (request, { params: { requestId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        sendBackRequest(tx, actorOf(request), {
          workspaceId,
          requestId,
          reader,
          today: seatToday(),
          reason: body.reason,
        }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.withdraw'],
    { preHandler: writing },
    async (request, { params: { requestId } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        withdrawRequest(tx, actorOf(request), { workspaceId, requestId, reader }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.markPaid'],
    { preHandler: writing },
    async (request, { params: { requestId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        markPaid(tx, actorOf(request), {
          workspaceId,
          requestId,
          reader,
          today: seatToday(),
          paidOn: body.paidOn,
        }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(
    app,
    contracts['reimbursements.setBudgetLine'],
    { preHandler: writing },
    async (request, { params: { requestId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(request);
      const after = await db.transaction((tx) =>
        setBudgetLine(tx, actorOf(request), {
          workspaceId,
          requestId,
          reader,
          budgetLineId: body.budgetLineId,
        }),
      );
      await budgetsMoved(request);
      return shown(request, after, reader);
    },
  );

  serve(app, contracts['reimbursements.settings'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return {
      ...(await settingsView(db, workspaceId, seatToday())),
      mayManage: mayManage(request),
    };
  });

  serve(
    app,
    contracts['reimbursements.setSettings'],
    { preHandler: managing },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        setSettings(tx, actorOf(request), {
          workspaceId,
          seatIds: body.seatIds,
          currency: body.currency,
        }),
      );
      return {
        ...(await settingsView(db, workspaceId, seatToday())),
        mayManage: mayManage(request),
      };
    },
  );
}
