import {
  closedStatusList,
  decisionDissents,
  decisions,
  delegations,
  documents,
  documentVisibleTo,
  type Executor,
  favourites,
  issues,
  projectRowVisibleTo,
  projects,
  seats,
  seatTerms,
  termHolderIsMember,
  workspaceMembers,
} from '@robis/database';
import {
  BRIEF_BOARDS,
  BRIEF_DECISIONS,
  BRIEF_DOCUMENTS,
  BRIEF_MEETINGS,
  BRIEF_OWNED,
  can,
  decisionKey,
  isClosed,
  keyDocuments,
  type Role,
  SEAT_PAGE_ITEMS_MAX,
  seatTermIsNew,
  type WelcomeBrief,
} from '@robis/shared';
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { expectationOf } from '../attendance/store.ts';
import { budgetsForBrief } from '../budgets/store.ts';
import { decisionVisibleTo } from '../decisions/store.ts';
import { duesForBrief } from '../dues/store.ts';
import { readableCharter } from '../handover/catch-up.ts';
import { meetingsAhead } from '../handover/holdings.ts';
import { seatsOfferedIn } from '../organization/store.ts';
import { binderOf, ownedBy, seatList } from '../seats/store.ts';
import { goalOf } from '../service-hours/goal.ts';

/**
 * A welcome brief (X2): what the record says, for someone new to the
 * workspace or to a seat, worked out on each read. Every part is read
 * through the helpers the rest of the API reads it through, so nothing
 * here decides who may read what: boards by `projectRowVisibleTo`,
 * decisions by `decisionVisibleTo`, documents by `documentVisibleTo`, a
 * seat's work by `ownedBy`. Each query is kept to the workspace, and each
 * part is asked for only when the reader's role reads that kind at all.
 */

export type BriefReader = { workspaceId: string; readerId: string; role: Role; today: string };

/** Decisions in force, newest first, each with a count of the dissent recorded on it. */
async function decisionsInForce(db: Executor, { workspaceId, readerId }: BriefReader) {
  const rows = await db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      decidedAt: decisions.decidedAt,
      // Table-qualified: a one-table select would name the columns bare.
      dissent: sql<number>`(select count(*)::int from ${decisionDissents} dd_
        where dd_.decision_id = ${decisions}.id and dd_.workspace_id = ${decisions}.workspace_id)`,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        eq(decisions.status, 'decided'),
        decisionVisibleTo(readerId),
      ),
    )
    .orderBy(desc(decisions.decidedAt), desc(decisions.number))
    .limit(BRIEF_DECISIONS);
  return rows.map(({ number, decidedAt, ...row }) => ({
    ...row,
    key: decisionKey(number),
    // Never null once decided: the database holds a decided one to its day.
    decidedAt: decidedAt!,
  }));
}

/** Active boards the reader may read with open work, counted; waiting in triage is not on a board yet. */
function boardsWithWork(db: Executor, { workspaceId, readerId }: BriefReader) {
  const open = sql<number>`count(${issues.id})::int`;
  return db
    .select({
      id: projects.id,
      key: projects.key,
      name: projects.name,
      open,
      inProgress: sql<number>`(count(${issues.id})
        filter (where ${issues.status} in ('IN_PROGRESS', 'IN_REVIEW')))::int`,
    })
    .from(projects)
    .innerJoin(
      issues,
      and(
        eq(issues.projectId, projects.id),
        eq(issues.workspaceId, workspaceId),
        isNull(issues.triageEnteredAt),
        sql`${issues.status} not in ${closedStatusList}`,
      ),
    )
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        eq(projects.archived, false),
        projectRowVisibleTo(readerId),
      ),
    )
    .groupBy(projects.id)
    .orderBy(desc(open), asc(sql`lower(${projects.name})`), asc(projects.id))
    .limit(BRIEF_BOARDS);
}

/**
 * Documents people keep close: published ones the reader may read, by how
 * many keep each as a favourite, then by the latest change. A few more than
 * shown, so leaving out the charter and binders still fills the list.
 */
async function documentsKeptClose(
  db: Executor,
  { workspaceId, readerId }: BriefReader,
  leaveOut: ReadonlySet<string>,
) {
  const kept = sql<number>`(select count(*)::int from ${favourites} fv_
    where fv_.kind = 'document' and fv_.target_id = ${documents}.id
      and fv_.workspace_id = ${documents}.workspace_id)`;
  const rows = await db
    .select({
      id: documents.id,
      title: documents.title,
      updatedAt: documents.updatedAt,
      favourites: kept,
    })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        eq(documents.draft, false),
        documentVisibleTo(readerId),
      ),
    )
    .orderBy(desc(kept), desc(documents.updatedAt), asc(documents.id))
    .limit(BRIEF_DOCUMENTS + leaveOut.size);
  return keyDocuments(rows, leaveOut).map(({ updatedAt: _, ...row }) => row);
}

/** Seats in use and who holds each today. */
async function whoIsWho(db: Executor, { workspaceId, today }: BriefReader) {
  const all = await seatList(db, workspaceId, today);
  return all
    .filter((seat) => seat.archivedAt === null)
    .slice(0, SEAT_PAGE_ITEMS_MAX)
    .map((seat) => ({
      id: seat.id,
      name: seat.name,
      holderId: seat.holder?.userId ?? null,
      holderName: seat.holder?.name ?? null,
    }));
}

/**
 * The reader's own terms not yet over, on seats in use: one per seat, the
 * earliest. Only while they are a member above guest, as for any holder.
 */
async function termsHeld(db: Executor, { workspaceId, readerId, today }: BriefReader) {
  const rows = await db
    .select({
      id: seats.id,
      name: seats.name,
      binderDocumentId: seats.binderDocumentId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .innerJoin(
      seats,
      and(
        eq(seats.id, seatTerms.seatId),
        eq(seats.workspaceId, workspaceId),
        isNull(seats.archivedAt),
      ),
    )
    .innerJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        eq(seatTerms.userId, readerId),
        gte(seatTerms.endsOn, today),
      ),
    )
    .orderBy(asc(seatTerms.startsOn), asc(seats.id))
    .limit(SEAT_PAGE_ITEMS_MAX);
  const firstOfEach = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!firstOfEach.has(row.id)) firstOfEach.set(row.id, row);
  return [...firstOfEach.values()];
}

/** Authority delegated to a seat and in force today, the soonest reviewed first. */
function delegatedTo(db: Executor, { workspaceId, today }: BriefReader, seatId: string) {
  return db
    .select({ id: delegations.id, what: delegations.what, limit: delegations.limitText })
    .from(delegations)
    .where(
      and(
        eq(delegations.workspaceId, workspaceId),
        eq(delegations.holderKind, 'seat'),
        eq(delegations.seatId, seatId),
        lte(delegations.startsOn, today),
        isNull(delegations.endedOn),
        or(isNull(delegations.endsOn), gte(delegations.endsOn, today)),
      ),
    )
    .orderBy(asc(delegations.reviewOn), asc(delegations.what), asc(delegations.id))
    .limit(BRIEF_OWNED);
}

/**
 * The reader's seats with their binders, the open work each owns that the
 * reader may read, and the authority delegated to each, for a member.
 */
async function mySeats(db: Executor, reader: BriefReader, member: boolean) {
  const held = await termsHeld(db, reader);
  return Promise.all(
    held.map(async (term) => {
      const [binder, owns, delegated] = await Promise.all([
        binderOf(db, reader.workspaceId, term.binderDocumentId, reader.readerId),
        ownedBy(db, reader.workspaceId, term.id, reader.readerId),
        member ? delegatedTo(db, reader, term.id) : Promise.resolve([]),
      ]);
      return {
        id: term.id,
        name: term.name,
        startsOn: term.startsOn,
        endsOn: term.endsOn,
        state: term.startsOn > reader.today ? ('upcoming' as const) : ('current' as const),
        isNew: seatTermIsNew(term, reader.today),
        binder,
        owns: {
          issues: owns.issues.filter((issue) => !isClosed(issue.status)).slice(0, BRIEF_OWNED),
          decisions: owns.decisions
            .filter((decision) => decision.status === 'proposed' || decision.status === 'decided')
            .slice(0, BRIEF_OWNED),
          documents: owns.documents.filter((doc) => doc.id !== binder?.id).slice(0, BRIEF_OWNED),
        },
        delegations: delegated,
      };
    }),
  );
}

const nothing = <T>(): Promise<T[]> => Promise.resolve([]);

/** No dues: for a guest, an agent, or where seats are not offered. */
const NO_DUES = { payingSeat: null, periods: [] };

/** The reader's welcome brief, each part as they may read it. */
export async function welcomeBrief(db: Executor, reader: BriefReader): Promise<WelcomeBrief> {
  const { role } = reader;
  const reads = (permission: Parameters<typeof can>[1]) => can(role, permission);
  const seatsHere = reads('seat:read') && (await seatsOfferedIn(db, reader.workspaceId));
  const member = seatsHere && reads('reimbursement:file');
  const [charter, own] = await Promise.all([
    reads('project:read') ? readableCharter(db, reader) : Promise.resolve(null),
    seatsHere
      ? mySeats(db, reader, member)
      : nothing<Awaited<ReturnType<typeof mySeats>>[number]>(),
  ]);
  const leaveOut = new Set<string>([
    ...(charter ? [charter.documentId] : []),
    ...own.flatMap((seat) => (seat.binder ? [seat.binder.id] : [])),
  ]);
  const [
    decided,
    boards,
    meetings,
    keyDocs,
    seatsInUse,
    dues,
    attendanceExpectation,
    serviceHoursGoal,
    budgetsNow,
  ] = await Promise.all([
    reads('decision:read') ? decisionsInForce(db, reader) : nothing<never>(),
    reads('project:read') ? boardsWithWork(db, reader) : nothing<never>(),
    reads('meeting:read')
      ? meetingsAhead(db, reader.workspaceId, { limit: BRIEF_MEETINGS })
      : nothing<never>(),
    reads('project:read') ? documentsKeptClose(db, reader, leaveOut) : nothing<never>(),
    seatsHere ? whoIsWho(db, reader) : nothing<never>(),
    member ? duesForBrief(db, reader.workspaceId, reader.readerId) : Promise.resolve(NO_DUES),
    member ? expectationOf(db, reader.workspaceId) : Promise.resolve(null),
    member ? goalOf(db, reader.workspaceId) : Promise.resolve(null),
    member ? budgetsForBrief(db, reader.workspaceId, reader.today) : nothing<never>(),
  ]);
  return {
    charter,
    mySeats: own,
    decisions: decided,
    boards,
    meetings,
    documents: keyDocs,
    seats: seatsInUse,
    dues,
    attendanceExpectation,
    serviceHoursGoal,
    budgets: budgetsNow,
  };
}
