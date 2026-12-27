import { type Database, publishEvent } from '@robis/database';
import { contracts, WORKFLOW_KEYS, type WorkflowKey } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { listApprovers, setApprover } from '../workflows/approvers.ts';
import { changeWorkflow, listWorkflows, setAllPaused } from '../workflows/catalogue.ts';

/** Changes to workflows one admin may make in a minute. */
const CHANGES_PER_MINUTE = 30;

/** A key from the path, or not found: the catalogue is fixed. */
function keyOf(key: string): WorkflowKey {
  if (!(WORKFLOW_KEYS as readonly string[]).includes(key)) {
    throw ApiError.notFound('Workflow not found');
  }
  return key as WorkflowKey;
}

/**
 * Agent workflows (slice 2): every member sees the catalogue, each
 * workflow in a sentence; only admins (`automation:manage`) turn one on,
 * pause it, or let it set priority and labels directly.
 */
export async function workflowRoutes(
  app: FastifyInstance,
  opts: {
    db: Database /** Whether a language model is set up (SUMMARY_API_KEY). */;
    keyed: boolean;
  },
) {
  const { db } = opts;
  const providerReady = opts.keyed;
  const manage = [
    requireAuth,
    requireMembership(db, 'automation:manage'),
    rateLimit({ name: 'workflows', limit: CHANGES_PER_MINUTE, windowMs: 60_000 }),
  ];

  serve(
    app,
    contracts['workflows.list'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request) => listWorkflows(db, currentMembership(request).workspaceId, { providerReady }),
  );

  serve(
    app,
    contracts['workflows.update'],
    { preHandler: manage },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const key = keyOf(params.key);
      const actor = { ...auditActor(request), name: currentUser(request).name };
      const { agentAdded } = await db.transaction((tx) =>
        changeWorkflow(tx, actor, { workspaceId, key, change: body }),
      );
      // A new agent member: every member list hears of it.
      if (agentAdded) {
        await publishEvent(db, {
          type: 'member.changed',
          workspaceId,
          actorId: currentUser(request).id,
        });
      }
      const { workflows } = await listWorkflows(db, workspaceId, { providerReady });
      return { workflow: workflows.find((workflow) => workflow.key === key)! };
    },
  );

  serve(
    app,
    contracts['workflows.approvers'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request) => ({
      boards: await listApprovers(
        db,
        currentMembership(request).workspaceId,
        currentUser(request).id,
      ),
    }),
  );

  serve(
    app,
    contracts['workflows.setApprover'],
    { preHandler: manage },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const board = await db.transaction((tx) =>
        setApprover(tx, auditActor(request), {
          workspaceId,
          projectId: params.projectId,
          userId: body.userId,
        }),
      );
      return { board };
    },
  );

  serve(app, contracts['workflows.pauseAll'], { preHandler: manage }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    await db.transaction((tx) => setAllPaused(tx, auditActor(request), workspaceId, body.paused));
    return { allPaused: body.paused };
  });
}
