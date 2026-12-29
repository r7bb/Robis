import { type Database, type Executor, publishEvent, type Tx } from '@robis/database';
import {
  contracts,
  type HandoverActor,
  mayManageHandover,
  mayTickHandover,
  seatToday,
} from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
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
import { openByHand, retroToLink } from '../seat-handovers/by-hand.ts';
import { holdSeat, termById } from '../seat-handovers/open.ts';
import { type HandoverRow, handoverDetail, handoverIn } from '../seat-handovers/store.ts';
import {
  assertOpen,
  cancelHandover,
  linkRetro,
  setRemoveAccess,
  tickItem,
  writeLetter,
} from '../seat-handovers/write.ts';
import { type SeatRow, seatIn } from '../seats/store.ts';
import { localeOf } from './seats.ts';

/** Handover changes one person makes in a minute: far more than ticking through a checklist needs. */
const WRITES_PER_MINUTE = 30;

/** The reader as the handover rules see them. */
function actorOf(request: FastifyRequest): HandoverActor {
  const user = currentUser(request);
  return { userId: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
}

/** Refused unless the reader may manage handovers: an admin or owner, never an agent. */
function demandManage(request: FastifyRequest) {
  if (!mayManageHandover(actorOf(request))) {
    throw ApiError.forbidden('Only an admin or owner can do that');
  }
}

/** Refused unless the reader holds either side of the handover, or is an admin. */
async function demandHolder(db: Executor, request: FastifyRequest, row: HandoverRow) {
  const { workspaceId } = currentMembership(request);
  const [from, to] = await Promise.all([
    termById(db, workspaceId, row.fromTermId),
    termById(db, workspaceId, row.toTermId),
  ]);
  const holders = { fromUserId: from?.userId ?? null, toUserId: to?.userId ?? null };
  if (!mayTickHandover(actorOf(request), holders)) {
    throw ApiError.forbidden('Only the outgoing or incoming holder or an admin can do that');
  }
  return holders;
}

/**
 * Handovers between a seat's holders (O3); see the contracts for who may
 * do what. Every query is held to the caller's workspace and the seat in
 * the path; a stranger finds no workspace (404). Each change reads the
 * handover locked, under the seat's term lock, in one transaction with
 * its trail event.
 */
export async function seatHandoverRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'seat-handovers', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'seat:read'), requireSeats(db)];
  const writing = [...reading, limited];
  const managing = [requireAuth, requireMembership(db, 'seat:manage'), requireSeats(db), limited];

  /** The handover as the reader sees it now. */
  const answer = async (request: FastifyRequest, seatId: string, handoverId: string) => {
    const { workspaceId } = currentMembership(request);
    const row = await handoverIn(db, workspaceId, seatId, handoverId);
    return handoverDetail(db, workspaceId, row, actorOf(request));
  };

  /** One change to a handover, on its row read locked under the seat's lock. */
  const change = async (
    request: FastifyRequest,
    params: { seatId: string; handoverId: string },
    write: (tx: Tx, row: HandoverRow, seat: SeatRow) => Promise<unknown>,
  ) => {
    const { workspaceId } = currentMembership(request);
    const seat = await seatIn(db, workspaceId, params.seatId);
    const found = await handoverIn(db, workspaceId, seat.id, params.handoverId);
    await db.transaction(async (tx) => {
      await holdSeat(tx, seat.id);
      const row = await handoverIn(tx, workspaceId, seat.id, found.id, { lock: true });
      await write(tx, row, seat);
    });
    return answer(request, seat.id, found.id);
  };

  serve(
    app,
    contracts['seatHandovers.open'],
    { preHandler: managing },
    async (request, { params: { seatId }, body }) => {
      demandManage(request);
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const actor = { ...auditActor(request), id: user.id };
      const found = await seatIn(db, workspaceId, seatId);
      const made = await db.transaction((tx) =>
        openByHand(tx, actor, {
          workspaceId,
          seatId: found.id,
          today: seatToday(),
          ...body,
        }),
      );
      return answer(request, found.id, made);
    },
  );

  serve(
    app,
    contracts['seatHandovers.get'],
    { preHandler: reading },
    async (request, { params }) => {
      const seat = await seatIn(db, currentMembership(request).workspaceId, params.seatId);
      return answer(request, seat.id, params.handoverId);
    },
  );

  serve(
    app,
    contracts['seatHandovers.update'],
    { preHandler: managing },
    async (request, { params, body }) => {
      demandManage(request);
      return change(request, params, (tx, row, seat) =>
        setRemoveAccess(tx, auditActor(request), { row, seat, removeAccess: body.removeAccess }),
      );
    },
  );

  serve(
    app,
    contracts['seatHandovers.cancel'],
    { preHandler: managing },
    async (request, { params }) => {
      demandManage(request);
      return change(request, params, (tx, row, seat) =>
        cancelHandover(tx, auditActor(request), { row, seat }),
      );
    },
  );

  serve(
    app,
    contracts['seatHandovers.tick'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const user = currentUser(request);
      return change(request, params, async (tx, row, seat) => {
        await demandHolder(tx, request, row);
        await tickItem(
          tx,
          { ...auditActor(request), id: user.id },
          {
            row,
            seat,
            itemId: params.itemId,
            done: body.done,
          },
        );
      });
    },
  );

  serve(
    app,
    contracts['seatHandovers.writeLetter'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const locale = await localeOf(db, user.id);
      let letterId = '';
      const detail = await change(request, params, async (tx, row, seat) => {
        const holders = await demandHolder(tx, request, row);
        if (holders.fromUserId !== user.id) {
          throw ApiError.forbidden('The letter is the outgoing holder’s to write');
        }
        letterId = await writeLetter(
          tx,
          { ...auditActor(request), id: user.id },
          {
            row,
            seat,
            user,
            locale,
            letter: body,
          },
        );
      });
      await publishEvent(db, {
        type: 'document.created',
        workspaceId,
        documentId: letterId,
        actorId: user.id,
      });
      return detail;
    },
  );

  serve(
    app,
    contracts['seatHandovers.setRetro'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const actor = { ...auditActor(request), id: user.id };
      const reader = {
        id: user.id,
        actor: { role, agent: user.kind === 'agent', observer: false },
      };
      let startedOn: string | null = null;
      let retroId = '';
      // Holders and the open state are checked under the lock before any
      // retrospective starts, so a refused link leaves nothing behind.
      const detail = await change(request, params, async (tx, row, seat) => {
        await demandHolder(tx, request, row);
        assertOpen(row);
        ({ retroId, startedOn } = await retroToLink(tx, actor, workspaceId, reader, body));
        await linkRetro(tx, auditActor(request), { row, seat, retroId });
      });
      if (startedOn) {
        await publishEvent(db, {
          type: 'retro.changed',
          workspaceId,
          projectId: startedOn,
          retroId,
          actorId: user.id,
        });
      }
      return detail;
    },
  );
}
