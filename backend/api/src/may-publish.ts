import { type Database, users } from '@robis/database';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { ApiError } from './errors.ts';
import { currentUser } from './plugins/authz.ts';

/**
 * A person, not an agent, with a confirmed address: speaking in public is
 * for them. Every route that puts something on a page anyone can read
 * asks this first: proof of work pages, release notes and the changelog,
 * and the public record.
 */
export async function assertMayPublish(db: Database, request: FastifyRequest): Promise<void> {
  const user = currentUser(request);
  if (user.kind !== 'human') throw ApiError.forbidden('A person publishes, not an agent');
  const [row] = await db
    .select({ verifiedAt: users.emailVerifiedAt })
    .from(users)
    .where(eq(users.id, user.id));
  if (!row?.verifiedAt) {
    throw ApiError.forbidden('Confirm your email address before publishing anything');
  }
}
