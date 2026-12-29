import type { Database } from '@robis/database';
import { can, contracts, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { myOrgDates, oneOrgDate, orgDateIn, orgDateList } from '../org-dates/store.ts';
import { archiveOrgDate, createOrgDate, updateOrgDate } from '../org-dates/write.ts';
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

/** Date changes one person makes in a minute: far more than setting up a year needs. */
const WRITES_PER_MINUTE = 30;

/** Whether the reader may manage dates: an admin's or owner's, never an agent's. */
function mayManage(request: FastifyRequest) {
  return (
    can(currentMembership(request).role, 'org_date:manage') && currentUser(request).kind !== 'agent'
  );
}

/**
 * The organization calendar (organization mode, O7). Everyone who reads
 * the workspace's calendar reads its yearly dates (`meeting:read`, guests
 * included, as with meetings); admins and owners add, change and archive
 * them (`org_date:manage`), never an agent. A stranger finds no workspace
 * (404). Where seats are not offered, nor are these (`requireSeats`).
 * Each person reads the dates on their own day across their workspaces.
 */
export async function orgDateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'org-dates', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'meeting:read'), requireSeats(db)];
  const managing = [
    requireAuth,
    requireMembership(db, 'org_date:manage'),
    requireSeats(db),
    limited,
  ];

  serve(app, contracts['orgDates.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return {
      dates: await orgDateList(db, workspaceId, seatToday()),
      mayManage: mayManage(request),
    };
  });

  serve(app, contracts['orgDates.create'], { preHandler: managing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const user = currentUser(request);
    const made = await db.transaction((tx) =>
      createOrgDate(tx, { ...auditActor(request), id: user.id }, { workspaceId, input: body }),
    );
    return { date: await oneOrgDate(db, workspaceId, made.id, seatToday()) };
  });

  serve(
    app,
    contracts['orgDates.update'],
    { preHandler: managing },
    async (request, { params: { dateId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const row = await orgDateIn(db, workspaceId, dateId);
      await db.transaction((tx) =>
        updateOrgDate(tx, auditActor(request), { workspaceId, dateId: row.id, input: body }),
      );
      return { date: await oneOrgDate(db, workspaceId, row.id, seatToday()) };
    },
  );

  serve(
    app,
    contracts['orgDates.archive'],
    { preHandler: managing },
    async (request, { params: { dateId } }) => {
      const { workspaceId } = currentMembership(request);
      const row = await orgDateIn(db, workspaceId, dateId);
      await db.transaction((tx) =>
        archiveOrgDate(tx, auditActor(request), { workspaceId, dateId: row.id }),
      );
      return { date: await oneOrgDate(db, workspaceId, row.id, seatToday()) };
    },
  );

  serve(
    app,
    contracts['orgDates.mine'],
    { preHandler: [requireAuth, requirePicture] },
    async (request, { query }) => ({
      dates: await myOrgDates(db, currentUser(request), query.on),
    }),
  );
}
