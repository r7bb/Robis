import {
  type Database,
  type Executor,
  findMembership,
  users,
  verifyAuditRange,
} from '@robis/database';
import {
  CONTRIBUTION_DEFAULT_DAYS,
  CONTRIBUTION_MIN_COUNT,
  CONTRIBUTION_PERIOD_DAYS_MAX,
  contracts,
  mayReadContribution,
  periodBounds,
  periodDays,
  shiftDay,
} from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import type { Asked } from '../contribution/items.ts';
import { chainHead, contributionCategories, periodRange } from '../contribution/record.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Contribution records (Milestone C): one person's record for a period,
 * worked out when asked and never stored; the same record as a file that
 * names the stretch of the audit trail it came from; and a check of that
 * stretch. Your own with `contribution:read_own`, a teammate's with
 * `contribution:read_team`; `mayReadContribution` decides which.
 */

/** Records one person may open in a minute: each is a dozen reads. */
const RECORDS_PER_MINUTE = 30;
/** Files one person may build in a minute: each is a record and more. */
const EXPORTS_PER_MINUTE = 6;
/**
 * Checks one person may run in a minute: each hashes a stretch of the
 * trail, which may be all of it, so as few as a full audit check allows.
 */
const VERIFIES_PER_MINUTE = 2;

type RecordQuery = { user?: string; from?: string; to?: string };

/** Today, as a UTC day. */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The period asked for, or the last 30 days; refused when it runs backwards or too long. */
function periodOf(query: RecordQuery): { from: string; to: string } {
  const to = query.to ?? today();
  const from = query.from ?? shiftDay(to, 1 - CONTRIBUTION_DEFAULT_DAYS);
  if (from > to) throw ApiError.badRequest('The period ends before it starts', 'bad_period');
  if (periodDays(from, to) > CONTRIBUTION_PERIOD_DAYS_MAX) {
    throw ApiError.badRequest('A record covers a year at most', 'bad_period');
  }
  return { from, to };
}

/**
 * Who and what is asked about, once the reader may read it: their own, or
 * a teammate's for those who may read the team's. Someone not in the team
 * (not in the workspace, or a guest, who is outside it and has no record
 * of their own to see) is not found.
 */
async function askedOf(db: Database, request: FastifyRequest, query: RecordQuery) {
  const { workspaceId, role } = currentMembership(request);
  const viewerId = currentUser(request).id;
  const subjectId = query.user ?? viewerId;
  if (!mayReadContribution({ role, userId: viewerId }, subjectId)) throw ApiError.forbidden();
  if (subjectId !== viewerId) {
    const subject = await findMembership(db, workspaceId, subjectId);
    if (!subject || subject.role === 'GUEST') throw ApiError.notFound('Person not found');
  }
  const [person] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.id, subjectId));
  if (!person) throw ApiError.notFound('Person not found');
  const { from, to } = periodOf(query);
  const asked: Asked = { workspaceId, subjectId, viewerId, from, to, ...periodBounds(from, to) };
  return { asked, person };
}

/** The record itself, as the page and the file both give it. */
async function recordOf(db: Executor, asked: Asked, person: { id: string; name: string }) {
  return {
    user: person,
    from: asked.from,
    to: asked.to,
    minCount: CONTRIBUTION_MIN_COUNT as typeof CONTRIBUTION_MIN_COUNT,
    categories: await contributionCategories(db, asked),
  };
}

export async function contributionRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const recordLimit = rateLimit({
    name: 'contribution',
    limit: RECORDS_PER_MINUTE,
    windowMs: 60_000,
  });
  const exportLimit = rateLimit({
    name: 'contribution-export',
    limit: EXPORTS_PER_MINUTE,
    windowMs: 60_000,
  });
  const verifyLimit = rateLimit({
    name: 'contribution-verify',
    limit: VERIFIES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reader = [requireAuth, requireMembership(db, 'contribution:read_own')];

  serve(
    app,
    contracts['contribution.get'],
    { preHandler: [...reader, recordLimit] },
    async (request, { query }) => {
      const { asked, person } = await askedOf(db, request, query);
      return recordOf(db, asked, person);
    },
  );

  /**
   * The file: the record, the stretch of the trail recorded in its period
   * and the chain's head, all read from one snapshot, so the range names
   * exactly the trail the record was read from.
   */
  serve(
    app,
    contracts['contribution.export'],
    { preHandler: [...reader, exportLimit] },
    async (request, { query }) => {
      const { asked, person } = await askedOf(db, request, query);
      return db.transaction(
        async (tx) => {
          const head = await chainHead(tx, asked.workspaceId);
          const range = head ? await periodRange(tx, asked, head.seq) : null;
          return {
            format: 'robis-contribution' as const,
            version: 1 as const,
            builtAt: new Date(),
            workspaceId: asked.workspaceId,
            record: await recordOf(tx, asked, person),
            audit: { range, head },
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  );

  serve(
    app,
    contracts['contribution.verify'],
    { preHandler: [...reader, verifyLimit] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      if (query.fromSeq > query.toSeq) {
        throw ApiError.badRequest('The range ends before it starts', 'bad_range');
      }
      const { ok, checked, broken } = await verifyAuditRange(db, workspaceId, query);
      return { ok, checked, broken };
    },
  );
}
