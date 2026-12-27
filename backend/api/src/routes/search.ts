import { type Database, resolveSearchFilters, searchWorkspace } from '@robis/database';
import { canonicalZone, contracts, parseSearchQuery, withoutSearchFilters } from '@robis/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Long enough for any real search; a query still running then is stopped. */
const SEARCH_TIMEOUT = '3s';
/** The most of a query read: longer than any real search, and what the box allows. */
const QUERY_MAX = 200;

/**
 * Search within one workspace.
 *
 * Scoped by the membership guard like everything else, so a query can only
 * ever reach rows the caller is already entitled to read -- the search index
 * is not a side door around authorization.
 */
export async function searchRoutes(
  app: FastifyInstance,
  opts: { db: Database; limits: RateLimits },
) {
  const { db, limits } = opts;

  serve(
    app,
    contracts['search.workspace'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:read'),
        // Full-text queries are the most expensive read here, so they get a
        // tighter budget than ordinary endpoints.
        rateLimit({ name: 'search', limit: limits.searchPerMinute, windowMs: 60_000 }),
      ],
    },
    async (request, { query: { q, type, limit, timeZone } }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const typed = (q ?? '').slice(0, QUERY_MAX);
      // Filters typed in the box (search-filters.ts); the words left are searched.
      const { filters } = parseSearchQuery(typed);
      // An unknown zone is no reason to refuse a search: the days are UTC's.
      const zone = (timeZone && canonicalZone(timeZone)) || 'UTC';

      // Typed into on every pause (C2): a query that runs long is stopped
      // rather than left holding a connection.
      const found = await db.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local statement_timeout = '${SEARCH_TIMEOUT}'`));
        // Names are looked up in this workspace only; one found nowhere stays a word.
        const { scope, applied } = await resolveSearchFilters(tx, workspaceId, viewerId, filters, {
          now: new Date(),
          timeZone: zone,
        });
        const results = await searchWorkspace(
          tx,
          workspaceId,
          viewerId,
          withoutSearchFilters(typed, applied),
          { type, limit, scope },
        );
        return { results, applied };
      });

      return {
        query: q ?? '',
        filters: found.applied.map(({ kind, value }) => ({ kind, value })),
        results: found.results,
      };
    },
  );
}
