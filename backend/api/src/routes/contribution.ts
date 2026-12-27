import {
  type ChainReport,
  type Database,
  findMembership,
  pgErrorCode,
  type Tx,
  users,
  verifyAuditRange,
} from '@robis/database';
import {
  CONTRIBUTION_DEFAULT_DAYS,
  CONTRIBUTION_FROM_TABLES,
  CONTRIBUTION_FROM_TRAIL,
  CONTRIBUTION_MIN_COUNT,
  CONTRIBUTION_PERIOD_DAYS_MAX,
  CONTRIBUTION_VERIFY_RANGE_MAX,
  can,
  canonicalZone,
  contracts,
  dayIn,
  mayReadContribution,
  periodBounds,
  periodDays,
  type Role,
  recordDigest,
  shiftDay,
  verifyRangeProblem,
} from '@robis/shared';
import { eq, sql } from 'drizzle-orm';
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
 * trail, up to `CONTRIBUTION_VERIFY_RANGE_MAX` events, so as few as a full
 * audit check allows.
 */
const VERIFIES_PER_MINUTE = 2;
/** Checks one workspace may run in a minute, all its people together. */
const WORKSPACE_VERIFIES_PER_MINUTE = 10;
/** Any one read of a check running longer than this is stopped. */
const VERIFY_STATEMENT_TIMEOUT = '5s';
/** Postgres's code for a statement stopped by `statement_timeout`. */
const QUERY_CANCELED = '57014';

type RecordQuery = { user?: string; from?: string; to?: string; timeZone?: string };

/** The zone asked for, as the runtime names it, or UTC; refused when it is not one. */
function zoneOf(asked: string | undefined): string {
  if (asked === undefined) return 'UTC';
  const zone = canonicalZone(asked);
  if (!zone) throw ApiError.badRequest('That is not a time zone', 'bad_time_zone');
  return zone;
}

/**
 * The period asked for, or the last 30 days up to today on the clock of
 * `zone`; refused when it runs backwards or too long.
 */
export function periodOf(query: RecordQuery, zone = 'UTC'): { from: string; to: string } {
  const to = query.to ?? dayIn(new Date(), zone);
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
  const timeZone = zoneOf(query.timeZone);
  const { from, to } = periodOf(query, timeZone);
  const asked: Asked = {
    workspaceId,
    subjectId,
    viewerId,
    from,
    to,
    timeZone,
    ...periodBounds(from, to, timeZone),
  };
  return { asked, person };
}

/**
 * Read in one repeatable read, read only transaction: every category, the
 * folded document counts and the log not yet folded come from one moment.
 */
export function inSnapshot<T>(db: Database, read: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(read, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

/** The record itself, as the page and the file both give it. */
async function recordOf(db: Tx, asked: Asked, person: { id: string; name: string }) {
  return {
    user: person,
    from: asked.from,
    to: asked.to,
    timeZone: asked.timeZone,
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
  // Per workspace as well as per person, so a team cannot between them walk
  // the trail many times a minute.
  const workspaceVerifyLimit = rateLimit({
    name: 'contribution-verify-workspace',
    limit: WORKSPACE_VERIFIES_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => `workspace:${(request.params as { workspaceId?: string }).workspaceId ?? ''}`,
  });
  const reader = [requireAuth, requireMembership(db, 'contribution:read_own')];

  serve(
    app,
    contracts['contribution.get'],
    { preHandler: [...reader, recordLimit] },
    async (request, { query }) => {
      const { asked, person } = await askedOf(db, request, query);
      return inSnapshot(db, (tx) => recordOf(tx, asked, person));
    },
  );

  /**
   * The file: the record, the stretch of the trail recorded in its period
   * and the chain's head, all read from one snapshot, so the range names
   * exactly the trail the record was read from; and a digest of the record
   * as it is sent, to recompute when the file is checked.
   */
  serve(
    app,
    contracts['contribution.export'],
    { preHandler: [...reader, exportLimit] },
    async (request, { query }) => {
      const { asked, person } = await askedOf(db, request, query);
      const built = await inSnapshot(db, async (tx) => {
        const head = await chainHead(tx, asked.workspaceId);
        const range = head ? await periodRange(tx, asked, head.seq) : null;
        return { record: await recordOf(tx, asked, person), range, head };
      });
      // Digested as it goes out: through the contract, as JSON.
      const record = contracts['contribution.export'].response.shape.record.parse(built.record);
      const sent: unknown = JSON.parse(JSON.stringify(record));
      return {
        format: 'robis-contribution' as const,
        version: 1 as const,
        builtAt: new Date(),
        workspaceId: asked.workspaceId,
        record,
        digest: { algorithm: 'sha256' as const, value: await recordDigest(sent) },
        audit: {
          covers: [...CONTRIBUTION_FROM_TRAIL],
          notCovered: [...CONTRIBUTION_FROM_TABLES],
          range: built.range,
          head: built.head,
        },
      };
    },
  );

  serve(
    app,
    contracts['contribution.verify'],
    { preHandler: [...reader, verifyLimit, workspaceVerifyLimit] },
    async (request, { query }) => {
      const { workspaceId, role } = currentMembership(request);
      const problem = verifyRangeProblem(query);
      if (problem === 'bad_range') {
        throw ApiError.badRequest('The range ends before it starts', 'bad_range');
      }
      if (problem === 'range_too_large') {
        throw ApiError.badRequest(
          `A check covers at most ${CONTRIBUTION_VERIFY_RANGE_MAX} events after the first`,
          'range_too_large',
        );
      }
      const { ok, checked, broken } = await checkRange(db, workspaceId, query);
      return { ok, checked, broken: broken && shownBreak(broken, role) };
    },
  );
}

/**
 * Walk the range in one read only snapshot, each read stopped if it runs
 * long. A range ending past the chain's head names events that never
 * existed, so it is refused rather than walked.
 */
async function checkRange(
  db: Database,
  workspaceId: string,
  range: { fromSeq: number; toSeq: number; toHash: string },
): Promise<ChainReport> {
  try {
    return await inSnapshot(db, async (tx) => {
      await tx.execute(sql.raw(`set local statement_timeout = '${VERIFY_STATEMENT_TIMEOUT}'`));
      const head = await chainHead(tx, workspaceId);
      if (!head || range.toSeq > head.seq) {
        throw ApiError.badRequest('The range ends past the newest event in the trail', 'bad_range');
      }
      return verifyAuditRange(tx, workspaceId, range);
    });
  } catch (error) {
    if (pgErrorCode(error) === QUERY_CANCELED) {
      throw new ApiError(503, 'check_timed_out', 'The check took too long. Try again shortly.');
    }
    throw error;
  }
}

/**
 * A break as the reader may see it: the event's id and the detail (which
 * can name a signing key) for those who may read the audit trail; the
 * sequence number and the reason for everyone else, which is all a file's
 * check needs.
 */
function shownBreak(broken: NonNullable<ChainReport['broken']>, role: Role) {
  if (can(role, 'audit:read')) return broken;
  return { seq: broken.seq, eventId: null, reason: broken.reason, detail: null };
}
