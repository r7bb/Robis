import { type Database, publishEvent } from '@robis/database';
import { can, contracts, DELEGATION_WRITES_PER_MINUTE, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { delegationIn, myDelegationReviews, registerOf } from '../delegations/store.ts';
import { addDelegation, changeDelegation, endDelegation } from '../delegations/write.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_REVIEW_READS_PER_MINUTE = 30;

/**
 * The register of delegated authority (organization mode). Reading needs
 * `reimbursement:file`: members and up, never a guest or an agent, as the
 * register of interests and the skills matrix do; adding, changing and
 * ending delegations needs `seat:manage` (owners and admins). A stranger
 * finds no workspace (404); where seats are not offered, nor is this
 * (`requireSeats`, 404). Days are the server's, as seats count them. Every
 * change tells open pages, which read the register again.
 */
export async function delegationRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const managing = [
    requireAuth,
    requireMembership(db, 'seat:manage'),
    requireSeats(db),
    rateLimit({ name: 'delegations', limit: DELEGATION_WRITES_PER_MINUTE, windowMs: 60_000 }),
  ];

  const changed = (workspaceId: string) =>
    publishEvent(db, { type: 'delegations.changed', workspaceId, actorId: null });

  /** The person writing: never an agent, whatever its role says. */
  function writer(request: FastifyRequest) {
    const user = currentUser(request);
    if (user.kind === 'agent') {
      throw ApiError.forbidden('People keep the register of delegations, not agents');
    }
    return { ...auditActor(request), id: user.id };
  }

  serve(app, contracts['delegations.list'], { preHandler: reading }, async (request) => {
    const { workspaceId, role } = currentMembership(request);
    const today = seatToday();
    return {
      delegations: await registerOf(db, workspaceId, today),
      today,
      canManage: can(role, 'seat:manage') && currentUser(request).kind !== 'agent',
    };
  });

  serve(
    app,
    contracts['delegations.create'],
    { preHandler: managing },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const today = seatToday();
      const row = await db.transaction((tx) => addDelegation(tx, workspaceId, actor, body, today));
      await changed(workspaceId);
      return { delegation: await delegationIn(db, workspaceId, row.id, today) };
    },
  );

  serve(
    app,
    contracts['delegations.update'],
    { preHandler: managing },
    async (request, { params: { delegationId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const today = seatToday();
      await db.transaction((tx) =>
        changeDelegation(tx, workspaceId, actor, { delegationId, change: body, today }),
      );
      await changed(workspaceId);
      return { delegation: await delegationIn(db, workspaceId, delegationId, today) };
    },
  );

  serve(
    app,
    contracts['delegations.end'],
    { preHandler: managing },
    async (request, { params: { delegationId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const today = seatToday();
      await db.transaction((tx) => endDelegation(tx, workspaceId, actor, { delegationId, today }));
      await changed(workspaceId);
      return { delegation: await delegationIn(db, workspaceId, delegationId, today) };
    },
  );

  serve(
    app,
    contracts['delegations.reviewsMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({
          name: 'my-delegation-reviews',
          limit: MY_REVIEW_READS_PER_MINUTE,
          windowMs: 60_000,
        }),
      ],
    },
    async (request, { query: { on } }) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { delegations: [] };
      return { delegations: await myDelegationReviews(db, user, on) };
    },
  );
}
