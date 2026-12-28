import type { Database } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { boardReport } from '../reports/board-report.ts';
import { loadProject } from './projects.ts';

/** Reports read in a minute: a period changed now and then, not a loop. */
const REPORTS_PER_MINUTE = 30;

/**
 * A board's report (`reports/board-report.ts`): read by anyone who may
 * read the board, guests included, as they read the board itself. A
 * private board they are not on, or one in another workspace, is the same
 * 404 as one that does not exist. Nothing is written or announced.
 */
export async function projectReportRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'project-report',
    limit: REPORTS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['projects.report'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const now = new Date();
      const period = {
        from: query.from ? new Date(query.from) : project.createdAt,
        to: query.to ? new Date(query.to) : now,
      };
      const board = {
        id: project.id,
        key: project.key,
        name: project.name,
        createdAt: project.createdAt,
      };
      return boardReport(db, workspaceId, board, period);
    },
  );
}
