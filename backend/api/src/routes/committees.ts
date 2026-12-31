import { type Database, publishEvent } from '@robis/database';
import { COMMITTEE_WRITES_PER_MINUTE, can, contracts, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { committeeView, registerOf } from '../committees/store.ts';
import { addCommittee, changeCommittee, removeCommittee } from '../committees/write.ts';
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

/**
 * The register of board committees (organization mode). Reading needs
 * `reimbursement:file`: members and up, never a guest or an agent, as the
 * register of delegations and the skills matrix do; adding, changing and
 * removing committees needs `seat:manage` (owners and admins). Each
 * committee's next meeting and how many it has held are there only for a
 * reader who may read meetings (`meeting:read`). A stranger
 * finds no workspace (404); where seats are not offered, nor is this
 * (`requireSeats`, 404). Every change tells open pages, which read the
 * register again.
 */
export async function committeeRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const managing = [
    requireAuth,
    requireMembership(db, 'seat:manage'),
    requireSeats(db),
    rateLimit({ name: 'committees', limit: COMMITTEE_WRITES_PER_MINUTE, windowMs: 60_000 }),
  ];

  const changed = (workspaceId: string) =>
    publishEvent(db, { type: 'committees.changed', workspaceId, actorId: null });

  /** The person writing: never an agent, whatever its role says. */
  function writer(request: FastifyRequest) {
    const user = currentUser(request);
    if (user.kind === 'agent') {
      throw ApiError.forbidden('People keep the register of committees, not agents');
    }
    return { ...auditActor(request), id: user.id };
  }

  serve(app, contracts['committees.list'], { preHandler: reading }, async (request) => {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    const today = seatToday();
    return {
      committees: await registerOf(db, workspaceId, {
        viewerId: user.id,
        today,
        seesMeetings: can(role, 'meeting:read'),
      }),
      today,
      canManage: can(role, 'seat:manage') && user.kind !== 'agent',
    };
  });

  serve(
    app,
    contracts['committees.create'],
    { preHandler: managing },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const row = await db.transaction((tx) => addCommittee(tx, workspaceId, actor, body));
      await changed(workspaceId);
      return {
        committee: await committeeView(db, workspaceId, row.id, {
          viewerId: actor.id,
          today: seatToday(),
          seesMeetings: can(currentMembership(request).role, 'meeting:read'),
        }),
      };
    },
  );

  serve(
    app,
    contracts['committees.update'],
    { preHandler: managing },
    async (request, { params: { committeeId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      await db.transaction((tx) =>
        changeCommittee(tx, workspaceId, actor, { committeeId, change: body }),
      );
      await changed(workspaceId);
      return {
        committee: await committeeView(db, workspaceId, committeeId, {
          viewerId: actor.id,
          today: seatToday(),
          seesMeetings: can(currentMembership(request).role, 'meeting:read'),
        }),
      };
    },
  );

  serve(
    app,
    contracts['committees.remove'],
    { preHandler: managing },
    async (request, { params: { committeeId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      await db.transaction((tx) => removeCommittee(tx, workspaceId, actor, committeeId));
      await changed(workspaceId);
      return undefined;
    },
  );
}
