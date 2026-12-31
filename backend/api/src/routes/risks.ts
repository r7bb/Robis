import { type Database, publishEvent } from '@robis/database';
import { contracts, RISKS_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { listRisks, myRiskReviews, riskIn } from '../risks/store.ts';
import { createRisk, updateRisk } from '../risks/write.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_REVIEW_READS_PER_MINUTE = 30;

type Opts = { db: Database };

/** The caller as the trail names them, with their id. */
const writerOf = (request: FastifyRequest) => ({
  ...auditActor(request),
  id: currentUser(request).id,
});

/**
 * The risk register: read by anyone who reads the workspace, guests and
 * agents included (`risk:read`); added to and changed by members, admins
 * and owners (`risk:manage`, which no agent holds). A stranger, or a risk
 * of another workspace, is not found. Every change tells open pages, which
 * read the register again.
 */
export async function riskRoutes(app: FastifyInstance, { db }: Opts) {
  const writing = [
    requireAuth,
    requireMembership(db, 'risk:manage'),
    rateLimit({ name: 'risks', limit: RISKS_PER_MINUTE, windowMs: 60_000 }),
  ];
  const reading = [requireAuth, requireMembership(db, 'risk:read')];
  const changed = (workspaceId: string) =>
    publishEvent(db, { type: 'risks.changed', workspaceId, actorId: null });

  serve(app, contracts['risks.list'], { preHandler: reading }, async (request, { query }) => {
    const { workspaceId } = currentMembership(request);
    return { risks: await listRisks(db, workspaceId, query) };
  });

  serve(
    app,
    contracts['risks.get'],
    { preHandler: reading },
    async (request, { params: { riskId } }) => {
      const { workspaceId } = currentMembership(request);
      return { risk: await riskIn(db, workspaceId, riskId) };
    },
  );

  serve(app, contracts['risks.create'], { preHandler: writing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const id = await db.transaction((tx) => createRisk(tx, workspaceId, writerOf(request), body));
    await changed(workspaceId);
    return { risk: await riskIn(db, workspaceId, id) };
  });

  serve(
    app,
    contracts['risks.update'],
    { preHandler: writing },
    async (request, { params: { riskId }, body }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) => updateRisk(tx, workspaceId, writerOf(request), riskId, body));
      await changed(workspaceId);
      return { risk: await riskIn(db, workspaceId, riskId) };
    },
  );

  serve(
    app,
    contracts['risks.reviewsMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({ name: 'my-risk-reviews', limit: MY_REVIEW_READS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { query: { on } }) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { risks: [] };
      return { risks: await myRiskReviews(db, user, on) };
    },
  );
}
