import { countUsage, type Database } from '@robis/database';
import type { UsageFeature } from '@robis/shared';
import type { FastifyRequest } from 'fastify';

/**
 * Counts a use that leaves no audit event toward its feature (X5), once
 * the use itself is done: only where the workspace's owner turned usage
 * counts on, and never in the way of the use. A count that fails is
 * dropped with a warning naming the feature alone.
 */
export async function countUse(
  db: Database,
  request: FastifyRequest,
  workspaceId: string,
  feature: UsageFeature,
): Promise<void> {
  try {
    await countUsage(db, workspaceId, feature);
  } catch (error) {
    request.log.warn({ err: error, feature }, 'usage count not kept');
  }
}
