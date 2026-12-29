import {
  type Database,
  setUsageCountsOptIn,
  usageCountsOptedIn,
  workspaceUsage,
} from '@robis/database';
import { contracts, usagePeriod } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';

/**
 * Honest usage counts (X5), the owner's switch and view. Both are the
 * owner's alone (`usage:configure`): whether the workspace tells the
 * people who run the server which features it uses is what kind of place
 * it is, as stories are. The server's own report is `bun run usage:report`,
 * never a route.
 */
export async function usageCountRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const owners = { preHandler: [requireAuth, requireMembership(db, 'usage:configure')] };

  serve(app, contracts['workspaces.usageCounts'], owners, async (request) => {
    const { workspaceId } = currentMembership(request);
    if (!(await usageCountsOptedIn(db, workspaceId))) {
      return { optedIn: false, ...usagePeriod(new Date()), features: [] };
    }
    return { optedIn: true, ...(await workspaceUsage(db, workspaceId)) };
  });

  serve(app, contracts['workspaces.setUsageCounts'], owners, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const found = await db.transaction((tx) =>
      setUsageCountsOptIn(tx, auditActor(request), workspaceId, body.enabled),
    );
    if (!found) throw ApiError.notFound('Workspace not found');
    return { optedIn: body.enabled };
  });
}
