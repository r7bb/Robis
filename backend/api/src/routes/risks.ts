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
import { issuesOfRisk, issueToLink, linkIssue, unlinkIssue } from '../risks/issues.ts';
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
 * read the register again; a link to an issue, or one taken off, tells an
 * open page of that issue too.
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
  /** The register and the issue's own page, after a link made or taken off. */
  const relinked = async (request: FastifyRequest, issueId: string, projectId: string) => {
    const { workspaceId } = currentMembership(request);
    await changed(workspaceId);
    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId,
      projectId,
      issueId,
      actorId: currentUser(request).id,
    });
  };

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
      const risk = await riskIn(db, workspaceId, riskId);
      const issues = await issuesOfRisk(db, workspaceId, risk.id, currentUser(request).id);
      return { risk: { ...risk, issues } };
    },
  );

  serve(
    app,
    contracts['risks.linkIssue'],
    { preHandler: writing },
    async (request, { params: { riskId }, body: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const writer = writerOf(request);
      // The risk first: a risk not here is a 404 whatever the issue.
      await riskIn(db, workspaceId, riskId);
      const issue = await issueToLink(db, workspaceId, issueId, writer.id);
      const linked = await db.transaction((tx) =>
        linkIssue(tx, workspaceId, writer, riskId, issue),
      );
      if (linked) await relinked(request, issue.id, issue.projectId);
      return undefined;
    },
  );

  serve(
    app,
    contracts['risks.unlinkIssue'],
    { preHandler: writing },
    async (request, { params: { riskId, issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const projectId = await db.transaction((tx) =>
        unlinkIssue(tx, workspaceId, writerOf(request), riskId, issueId),
      );
      if (projectId) await relinked(request, issueId, projectId);
      return undefined;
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
