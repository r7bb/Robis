import type { Database } from '@robis/database';
import { contracts, seatToday } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { welcomeBrief } from '../welcome/brief.ts';

/** Briefs read in a minute: a page opened, not a loop. */
const READS_PER_MINUTE = 30;

/**
 * A welcome brief (X2), for anyone in the workspace, guests and observers
 * included, each part as they may read it (`welcome/brief.ts`). A stranger
 * finds no workspace (404). Read only: nothing is written or announced.
 */
export async function welcomeBriefRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = rateLimit({ name: 'welcome-brief', limit: READS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['joining.welcomeBrief'],
    { preHandler: [requireAuth, reading, requireMembership(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);
      return welcomeBrief(db, {
        workspaceId,
        readerId: currentUser(request).id,
        role,
        today: seatToday(),
      });
    },
  );
}
