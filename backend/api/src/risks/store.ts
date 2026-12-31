import {
  type Database,
  type Executor,
  memberNow,
  risks,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  isUuid,
  MY_RISK_REVIEWS_SHOWN,
  RISK_STANDING,
  RISKS_LIST_MAX,
  type RiskStatus,
  riskKey,
  riskScore,
} from '@robis/shared';
import { and, asc, eq, lte, ne, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Reading the risk register. Everyone in the workspace reads all of it,
 * guests and agents included: a risk is never on a board, so no board
 * keeps one from anyone. Another workspace's risk is not found.
 */

const RISK_COLUMNS = {
  id: risks.id,
  number: risks.number,
  title: risks.title,
  description: risks.description,
  likelihood: risks.likelihood,
  impact: risks.impact,
  // Only an owner who is still a member: one who has left reads as none.
  ownerId: workspaceMembers.userId,
  ownerName: users.name,
  mitigation: risks.mitigation,
  status: risks.status,
  reviewOn: risks.reviewOn,
  createdById: risks.createdBy,
  createdAt: risks.createdAt,
  updatedAt: risks.updatedAt,
  closedAt: risks.closedAt,
};

type RiskRow = {
  id: string;
  number: number;
  likelihood: number;
  impact: number;
  ownerId: string | null;
  ownerName: string | null;
};

/** A row as the API sends it: with its key and score, and no owner's name without an owner. */
function shown<T extends RiskRow>(row: T) {
  return {
    ...row,
    key: riskKey(row.number),
    score: riskScore(row),
    ownerName: row.ownerId ? row.ownerName : null,
  };
}

/** The owner's membership, while it lasts: an owner who has left joins nothing. */
const ownerStillHere = and(
  eq(workspaceMembers.workspaceId, risks.workspaceId),
  eq(workspaceMembers.userId, risks.ownerId),
  memberNow(),
);

const score = sql`${risks.likelihood} * ${risks.impact}`;

/** The register's order (`sortRisks`): highest score, soonest review (none last), then key. */
const REGISTER_ORDER = [
  sql`${score} desc`,
  sql`${risks.reviewOn} asc nulls last`,
  asc(risks.number),
];

/** A workspace's risks, filtered by status (or every status but closed) and owner. */
export async function listRisks(
  db: Executor,
  workspaceId: string,
  query: { status?: RiskStatus | typeof RISK_STANDING; ownerId?: string },
) {
  const parts: SQL[] = [eq(risks.workspaceId, workspaceId)];
  if (query.status === RISK_STANDING) parts.push(ne(risks.status, 'closed'));
  else if (query.status) parts.push(eq(risks.status, query.status));
  if (query.ownerId) parts.push(eq(workspaceMembers.userId, query.ownerId));
  const rows = await db
    .select(RISK_COLUMNS)
    .from(risks)
    .leftJoin(workspaceMembers, ownerStillHere)
    .leftJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(...parts))
    .orderBy(...REGISTER_ORDER)
    .limit(RISKS_LIST_MAX);
  return rows.map(shown);
}

const riskNotFound = () => ApiError.notFound('Risk not found');

/** A risk id from a path: one that is not a uuid is simply not here. */
function riskIdOf(riskId: string): string {
  if (!isUuid(riskId)) throw riskNotFound();
  return riskId;
}

/** One risk in the workspace, as the API sends it, or a 404. */
export async function riskIn(db: Executor, workspaceId: string, riskId: string) {
  const [row] = await db
    .select(RISK_COLUMNS)
    .from(risks)
    .leftJoin(workspaceMembers, ownerStillHere)
    .leftJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(risks.id, riskIdOf(riskId)), eq(risks.workspaceId, workspaceId)));
  if (!row) throw riskNotFound();
  return shown(row);
}

/** The risk's row in the workspace, held for a change, or a 404. */
export async function lockRisk(db: Executor, workspaceId: string, riskId: string) {
  const [row] = await db
    .select()
    .from(risks)
    .where(and(eq(risks.id, riskIdOf(riskId)), eq(risks.workspaceId, workspaceId)))
    .for('update');
  if (!row) throw riskNotFound();
  return row;
}

/**
 * Your day's risks to review: those `user` owns whose review day is on or
 * before `on` and that are not closed, in every workspace they are in
 * today (not where two-factor is required until they have it). The
 * longest waiting first.
 */
export async function myRiskReviews(
  db: Database,
  user: { id: string; hasTwoFactor: boolean },
  on: string,
) {
  const rows = await db
    .select({
      id: risks.id,
      number: risks.number,
      title: risks.title,
      workspaceId: risks.workspaceId,
      workspaceName: workspaces.name,
      reviewOn: risks.reviewOn,
      status: risks.status,
    })
    .from(risks)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, risks.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, risks.workspaceId))
    .where(
      and(
        eq(risks.ownerId, user.id),
        ne(risks.status, 'closed'),
        lte(risks.reviewOn, on),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
      ),
    )
    .orderBy(asc(risks.reviewOn), asc(workspaces.name), asc(risks.number))
    .limit(MY_RISK_REVIEWS_SHOWN);
  return rows.flatMap(({ number, reviewOn, ...row }) =>
    reviewOn === null ? [] : [{ ...row, key: riskKey(number), reviewOn }],
  );
}
