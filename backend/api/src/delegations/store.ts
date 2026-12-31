import {
  type Database,
  decisions,
  delegations,
  type Executor,
  memberNow,
  seatHolders,
  seats,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  can,
  type DelegationHolderState,
  decisionKey,
  delegationReviewIsDue,
  delegationStanding,
  isUuid,
  MY_DELEGATION_REVIEWS_SHOWN,
  ROLES,
  ROSTER_ROLES,
  sortDelegations,
} from '@robis/shared';
import { and, asc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { decisionOpenToAll } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';

/**
 * Reading the register of delegated authority (organization mode). Every
 * member reads all of it; who holds each delegation is worked out on the
 * day: a seat's holder that day, or the person named while they are on
 * the roster. Someone who left, or whose account went, reads as nobody.
 * Its decision is shown only while every member may read it. Every query
 * is held to the workspace.
 */

export type DelegationRow = typeof delegations.$inferSelect;

/** The person named, while they are a member above guest here today. */
const personStillHere = and(
  eq(workspaceMembers.workspaceId, delegations.workspaceId),
  eq(workspaceMembers.userId, delegations.personId),
  memberNow(),
  inArray(workspaceMembers.role, ROSTER_ROLES),
);

/** Its decision, in its workspace, while it is one every member may read. */
const decisionShown = and(
  eq(decisions.id, delegations.decisionId),
  eq(decisions.workspaceId, delegations.workspaceId),
  decisionOpenToAll(),
);

const COLUMNS = {
  row: delegations,
  seatName: seats.name,
  seatArchived: seats.archivedAt,
  personHere: workspaceMembers.userId,
  personName: users.name,
  decisionNumber: decisions.number,
  decisionTitle: decisions.title,
};

type Joined = {
  row: DelegationRow;
  seatName: string | null;
  seatArchived: Date | null;
  personHere: string | null;
  personName: string | null;
  decisionNumber: number | null;
  decisionTitle: string | null;
};

type Holder = { userId: string | null; name: string | null };

/** Who holds it on the day, as the API shows it. */
function holderOf(joined: Joined, seatHolder: Holder | undefined) {
  const { row } = joined;
  if (row.holderKind === 'seat') {
    const held = seatHolder?.userId ? seatHolder : null;
    const state: DelegationHolderState = held ? 'held' : 'vacant';
    return {
      kind: 'seat' as const,
      seatId: row.seatId,
      seatName: joined.seatName,
      userId: held?.userId ?? null,
      name: held?.name ?? null,
      state,
    };
  }
  const here = joined.personHere !== null;
  const state: DelegationHolderState = here ? 'held' : 'left';
  return {
    kind: 'person' as const,
    seatId: null,
    seatName: null,
    userId: here ? joined.personHere : null,
    name: here ? joined.personName : null,
    state,
  };
}

/** A delegation as the API sends it, on `today`. */
function delegationView(joined: Joined, seatHolder: Holder | undefined, today: string) {
  const { row } = joined;
  return {
    id: row.id,
    what: row.what,
    limit: row.limitText,
    mayPassOn: row.mayPassOn,
    holder: holderOf(joined, seatHolder),
    decision:
      row.decisionId && joined.decisionNumber !== null && joined.decisionTitle !== null
        ? {
            id: row.decisionId,
            key: decisionKey(joined.decisionNumber),
            title: joined.decisionTitle,
          }
        : null,
    sourceText: row.sourceText,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    reviewOn: row.reviewOn,
    endedOn: row.endedOn,
    standing: delegationStanding(row, today),
    reviewDue: delegationReviewIsDue(row, today),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export type DelegationView = ReturnType<typeof delegationView>;

function joinedIn(db: Executor, workspaceId: string, delegationId?: string) {
  return db
    .select(COLUMNS)
    .from(delegations)
    .leftJoin(
      seats,
      and(eq(seats.id, delegations.seatId), eq(seats.workspaceId, delegations.workspaceId)),
    )
    .leftJoin(workspaceMembers, personStillHere)
    .leftJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(decisions, decisionShown)
    .where(
      and(
        eq(delegations.workspaceId, workspaceId),
        delegationId ? eq(delegations.id, delegationId) : undefined,
      ),
    );
}

/** The views of `rows` on `today`, each seat's holder read once. */
async function viewsOf(db: Executor, workspaceId: string, rows: Joined[], today: string) {
  const seatIds = [
    ...new Set(
      rows.flatMap(({ row }) => (row.seatId && row.holderKind === 'seat' ? [row.seatId] : [])),
    ),
  ];
  const holders = await seatHolders(db, workspaceId, today, seatIds);
  return rows.map((joined) =>
    delegationView(joined, joined.row.seatId ? holders.get(joined.row.seatId) : undefined, today),
  );
}

/** The register on `today`: in force, then not yet started, then ended. */
export async function registerOf(db: Executor, workspaceId: string, today: string) {
  const rows = await joinedIn(db, workspaceId).orderBy(asc(delegations.createdAt));
  return sortDelegations(await viewsOf(db, workspaceId, rows, today), today);
}

const notFound = () => ApiError.notFound('Delegation not found');

/** One delegation of the workspace as the API sends it, or a 404. */
export async function delegationIn(
  db: Executor,
  workspaceId: string,
  delegationId: string,
  today: string,
): Promise<DelegationView> {
  if (!isUuid(delegationId)) throw notFound();
  const rows = await joinedIn(db, workspaceId, delegationId);
  const [view] = await viewsOf(db, workspaceId, rows, today);
  if (!view) throw notFound();
  return view;
}

/** The delegation's row in the workspace, held for a change, or a 404. */
export async function lockDelegation(
  db: Executor,
  workspaceId: string,
  delegationId: string,
): Promise<DelegationRow> {
  if (!isUuid(delegationId)) throw notFound();
  const [row] = await db
    .select()
    .from(delegations)
    .where(and(eq(delegations.id, delegationId), eq(delegations.workspaceId, workspaceId)))
    .for('update');
  if (!row) throw notFound();
  return row;
}

/** The roles that keep the register: owners and admins. */
const KEEPERS = ROLES.filter((role) => can(role, 'seat:manage'));

/**
 * Your day's delegations to review, for an owner or admin: those whose
 * review day is on or before `on` and that have not ended, in every
 * workspace where they keep the register today with organization mode on
 * (not where two-factor is required until they have it). The longest
 * waiting first.
 */
export async function myDelegationReviews(
  db: Database,
  user: { id: string; hasTwoFactor: boolean },
  on: string,
) {
  return db
    .select({
      id: delegations.id,
      what: delegations.what,
      workspaceId: delegations.workspaceId,
      workspaceName: workspaces.name,
      reviewOn: delegations.reviewOn,
    })
    .from(delegations)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, delegations.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
        inArray(workspaceMembers.role, KEEPERS),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, delegations.workspaceId))
    .where(
      and(
        eq(workspaces.organizationMode, true),
        lte(delegations.reviewOn, on),
        isNull(delegations.endedOn),
        or(isNull(delegations.endsOn), gte(delegations.endsOn, on)),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
      ),
    )
    .orderBy(asc(delegations.reviewOn), asc(workspaces.name), asc(delegations.what))
    .limit(MY_DELEGATION_REVIEWS_SHOWN);
}
