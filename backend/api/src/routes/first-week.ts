import { type Database, workspaceMembers } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { firstWeekOf } from '../first-week/steps.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Reads a minute: the landing opened in every tab, with room to spare. */
const READS_PER_MINUTE = 120;
/** Marks a minute: a board opened, a step skipped, the list put away; a person, not a script. */
const MARKS_PER_MINUTE = 30;
/** An agent has no first week: it is never shown one and keeps no marks. */
const NOT_FOR_AGENTS = { shown: false, steps: [] };

/**
 * Your first week in a workspace you joined (`first-week/steps.ts`). Each
 * route reads and writes the signed-in person's own seat in the workspace
 * named in the path, and nobody else's; nothing is announced or audited,
 * as it changes nothing anyone else sees.
 */
export async function firstWeekRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = rateLimit({
    name: 'first-week-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const marking = rateLimit({ name: 'first-week-mark', limit: MARKS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['firstWeek.get'],
    { preHandler: [requireAuth, reading, requireMembership(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind === 'agent') return NOT_FOR_AGENTS;
      return firstWeekOf(db, { workspaceId, userId: user.id }, role);
    },
  );

  serve(
    app,
    contracts['firstWeek.mark'],
    { preHandler: [requireAuth, marking, requireMembership(db, 'workspace:read')] },
    async (request, { body }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind === 'agent') return NOT_FOR_AGENTS;
      const userId = user.id;
      // Merged in the database, so two tabs marking at once both keep theirs;
      // a mark already kept is left alone rather than written again.
      await db
        .update(workspaceMembers)
        .set({
          firstWeek: sql`coalesce(${workspaceMembers.firstWeek}, '{}'::jsonb) || jsonb_build_object(${body.mark}::text, true)`,
        })
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, userId),
            sql`not (coalesce(${workspaceMembers.firstWeek}, '{}'::jsonb) ? ${body.mark}::text)`,
          ),
        );
      return firstWeekOf(db, { workspaceId, userId }, role);
    },
  );
}
