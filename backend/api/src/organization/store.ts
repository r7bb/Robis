import { type Database, type Executor, workspaces } from '@robis/database';
import { seatsAvailable } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ApiError } from '../errors.ts';
import { currentMembership } from '../plugins/authz.ts';

/**
 * Organization mode (O8), read: whether this workspace offers seats and
 * all that hangs on them (handovers, motions, minutes and yearly dates).
 */

/** Whether seats are offered in this workspace; a workspace not found offers none. */
export async function seatsOfferedIn(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ organizationMode: workspaces.organizationMode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row ? seatsAvailable(row) : false;
}

/**
 * Where seats are not offered, their routes are not there either, nor are
 * those of what hangs on them: the same 404 as a stranger. After
 * `requireMembership`, which names the workspace.
 */
export function requireSeats(db: Database): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    if (!(await seatsOfferedIn(db, currentMembership(request).workspaceId))) {
      throw ApiError.notFound('Not found');
    }
  };
}
