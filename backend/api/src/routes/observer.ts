import type { Database } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import {
  type ObserverReader,
  readCheckins,
  readDecisions,
  readOverview,
  readRecord,
} from '../course/observer-reads.ts';
import { requireObserver } from '../course/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * The observer's reads (D5): a guest an admin chose reads, for the members
 * who said yes, their contribution records as counts, the check ins as
 * counts for the team as a whole, and the decisions. The reads themselves,
 * shared with a linked course's instructors, are in `observer-reads.ts`;
 * every one is an `observer.viewed` event in the audit trail.
 */

/** Reads one observer may make in a minute: a page and its refreshes, not a script. */
const READS_PER_MINUTE = 60;

const readerOf = (request: FastifyRequest): ObserverReader => ({
  workspaceId: currentMembership(request).workspaceId,
  viewerId: currentUser(request).id,
  actor: auditActor(request),
});

export async function observerRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const limit = rateLimit({ name: 'observer', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const observer = [
    requireAuth,
    requireMembership(db, 'workspace:read'),
    requireObserver(db),
    limit,
  ];

  serve(app, contracts['observer.overview'], { preHandler: observer }, async (request) =>
    readOverview(db, readerOf(request)),
  );

  serve(
    app,
    contracts['observer.record'],
    { preHandler: observer },
    async (request, { params: { userId }, query }) =>
      readRecord(db, readerOf(request), userId, query),
  );

  serve(app, contracts['observer.checkins'], { preHandler: observer }, async (request) =>
    readCheckins(db, readerOf(request)),
  );

  serve(app, contracts['observer.decisions'], { preHandler: observer }, async (request) =>
    readDecisions(db, readerOf(request)),
  );
}
