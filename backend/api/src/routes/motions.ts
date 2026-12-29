import { type Database, publishEvent, type Tx, users } from '@robis/database';
import { contracts, isLocale, MOTION_WRITES_PER_MINUTE, seatToday } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { tellMinutesChanged } from '../minutes/tell.ts';
import type { MinutesChanged } from '../minutes/write.ts';
import { meetingIn, motionsBoard, type Viewer } from '../motions/store.ts';
import { castVote, closeVote, voidVote } from '../motions/vote.ts';
import {
  moveMotion,
  openDebate,
  openVote,
  secondMotion,
  setPresence,
  setQuorumRule,
  withdrawMotion,
} from '../motions/write.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import type { ProofKeys } from '../proofs/signing.ts';

/**
 * Motions and votes in a meeting (organization mode, O4). Whoever may read
 * the meeting reads its motions; moving, seconding and voting need a
 * member's `motion:take_part` (never a guest's, an observer's or an
 * agent's) and a voting seat held today, which the writes check; the
 * chair's steps need the meeting's organiser or an admin. A stranger finds
 * no workspace (404). A motion may approve or correct minutes of an
 * earlier meeting (O5); closing it adopted signs them with `keys`. Each write answers with the meeting's motions as
 * they now stand, and tells open pages, with no actor, to read them again.
 */
export async function motionRoutes(app: FastifyInstance, opts: { db: Database; keys: ProofKeys }) {
  const { db, keys } = opts;
  const limited = rateLimit({
    name: 'motions',
    limit: MOTION_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  // Only where organization mode offers them, as seats are (O8).
  const offered = requireSeats(db);
  const reading = [requireAuth, requireMembership(db, 'meeting:read'), offered];
  const takingPart = [requireAuth, requireMembership(db, 'motion:take_part'), offered, limited];
  const chairing = [requireAuth, requireMembership(db, 'meeting:read'), offered, limited];

  function viewerOf(request: FastifyRequest): Viewer {
    const user = currentUser(request);
    return { id: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
  }

  function contextOf(request: FastifyRequest) {
    const user = currentUser(request);
    return {
      actor: { ...auditActor(request), id: user.id },
      ctx: {
        workspaceId: currentMembership(request).workspaceId,
        viewer: viewerOf(request),
        today: seatToday(),
      },
    };
  }

  /** The meeting's motions as the asker now sees them. */
  async function boardFor(request: FastifyRequest, meetingId: string) {
    const { workspaceId } = currentMembership(request);
    const meeting = await meetingIn(db, workspaceId, meetingId);
    return motionsBoard(db, workspaceId, meeting, viewerOf(request), seatToday());
  }

  /** Run a write, tell open pages, and answer with the meeting's motions. */
  async function write(request: FastifyRequest, step: (tx: Tx) => Promise<string>) {
    const meetingId = await db.transaction(step);
    await publishEvent(db, {
      type: 'motions.changed',
      workspaceId: currentMembership(request).workspaceId,
      meetingId,
      actorId: null,
    });
    return boardFor(request, meetingId);
  }

  /** The chair's language, for the line a decision made from a motion carries. */
  async function localeOf(userId: string) {
    const [row] = await db.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
    return isLocale(row?.locale) ? row.locale : 'en';
  }

  serve(
    app,
    contracts['motions.list'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => boardFor(request, meetingId),
  );

  serve(
    app,
    contracts['motions.create'],
    { preHandler: takingPart },
    async (request, { params: { meetingId }, body }) => {
      const { actor, ctx } = contextOf(request);
      const locale = await localeOf(actor.id);
      return write(request, (tx) => moveMotion(tx, actor, { ...ctx, meetingId, locale, ...body }));
    },
  );

  serve(
    app,
    contracts['motions.second'],
    { preHandler: takingPart },
    async (request, { params: { motionId }, body }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => secondMotion(tx, actor, { ...ctx, motionId, ...body }));
    },
  );

  serve(
    app,
    contracts['motions.debate'],
    { preHandler: chairing },
    async (request, { params: { motionId } }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => openDebate(tx, actor, { ...ctx, motionId }));
    },
  );

  serve(
    app,
    contracts['motions.openVote'],
    { preHandler: chairing },
    async (request, { params: { motionId }, body: { method } }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => openVote(tx, actor, { ...ctx, motionId, method }));
    },
  );

  serve(
    app,
    contracts['motions.cast'],
    { preHandler: takingPart },
    async (request, { params: { motionId }, body }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => castVote(tx, actor, { ...ctx, motionId, ...body }));
    },
  );

  serve(
    app,
    contracts['motions.close'],
    { preHandler: chairing },
    async (request, { params: { motionId }, body: { totals } }) => {
      const { actor, ctx } = contextOf(request);
      const locale = await localeOf(actor.id);
      // Minutes approved or corrected by it (O5), told of once it is done.
      let settled: MinutesChanged | null = null;
      const board = await write(request, async (tx) => {
        const closed = await closeVote(tx, actor, {
          ...ctx,
          motionId,
          locale,
          keys,
          ...(totals ? { totals } : {}),
        });
        settled = closed.minutes;
        return closed.meetingId;
      });
      if (settled) {
        await tellMinutesChanged(db, settled, { workspaceId: ctx.workspaceId, actorId: actor.id });
      }
      return board;
    },
  );

  serve(
    app,
    contracts['motions.void'],
    { preHandler: chairing },
    async (request, { params: { motionId } }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => voidVote(tx, actor, { ...ctx, motionId }));
    },
  );

  serve(
    app,
    contracts['motions.withdraw'],
    { preHandler: chairing },
    async (request, { params: { motionId } }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => withdrawMotion(tx, actor, { ...ctx, motionId }));
    },
  );

  serve(
    app,
    contracts['motions.attendance'],
    { preHandler: chairing },
    async (request, { params: { meetingId }, body }) => {
      const { actor, ctx } = contextOf(request);
      return write(request, (tx) => setPresence(tx, actor, { ...ctx, meetingId, ...body }));
    },
  );

  serve(
    app,
    contracts['motions.quorumRule'],
    { preHandler: [requireAuth, requireMembership(db, 'seat:manage'), offered, limited] },
    async (request, { body: { rule } }) => {
      const { actor, ctx } = contextOf(request);
      if (ctx.viewer.agent) throw ApiError.forbidden();
      await db.transaction((tx) =>
        setQuorumRule(tx, actor, { workspaceId: ctx.workspaceId, rule }),
      );
      return { rule };
    },
  );
}
