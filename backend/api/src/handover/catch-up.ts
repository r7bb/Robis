import {
  boardVisibleTo,
  closedStatusList,
  cycles,
  decisions,
  documents,
  type Executor,
  issues,
  milestones,
  posts,
  projectRowVisibleTo,
  projects,
  retros,
  users,
  workspaceCharters,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  CATCH_UP_DECISIONS,
  CATCH_UP_MEETINGS,
  CATCH_UP_NOTES,
  CATCH_UP_UNASSIGNED,
  decisionKey,
  firstWeekShown,
  HANDOVER_NOTES_DAYS,
  type NewcomerCatchUp,
  NO_FIRST_WEEK_MARKS,
} from '@robis/shared';
import { and, asc, desc, eq, gte, isNull, ne, sql } from 'drizzle-orm';
import { decisionVisibleTo } from '../decisions/store.ts';
import { tryNextOf } from '../retros/store.ts';
import { meetingsAhead } from './holdings.ts';

/**
 * A newcomer's catch-up: what the team agreed (its charter), decided, said
 * it would try next, has waiting for someone, has coming up, and the notes
 * left by those who handed their work on. Read only, in a fixed handful of
 * queries, each kept to the workspace and to what the reader may read:
 * nothing from a private board they are not on.
 */

const DAY_MS = 86_400_000;

type Reader = { workspaceId: string; readerId: string };

/** Offered on Home in someone's first two weeks here, as their first week is, never to the maker. */
async function offered(db: Executor, { workspaceId, readerId }: Reader, now: Date) {
  const [seat] = await db
    .select({ joinedAt: workspaceMembers.createdAt, createdBy: workspaces.createdBy })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, readerId)),
    )
    .limit(1);
  if (!seat) return false;
  return firstWeekShown({ ...seat, userId: readerId, marks: NO_FIRST_WEEK_MARKS }, now);
}

/** The team charter, when there is one the reader may read; the welcome brief reads it too. */
export async function readableCharter(db: Executor, { workspaceId, readerId }: Reader) {
  const [row] = await db
    .select({ documentId: documents.id, title: documents.title })
    .from(workspaceCharters)
    .innerJoin(documents, eq(documents.id, workspaceCharters.documentId))
    .where(
      and(
        eq(workspaceCharters.workspaceId, workspaceId),
        eq(documents.workspaceId, workspaceId),
        eq(documents.draft, false),
        boardVisibleTo(readerId, documents.projectId),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function lastDecisions(db: Executor, { workspaceId, readerId }: Reader) {
  const rows = await db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      status: decisions.status,
      decidedAt: decisions.decidedAt,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        ne(decisions.status, 'proposed'),
        decisionVisibleTo(readerId),
      ),
    )
    .orderBy(desc(decisions.decidedAt), desc(decisions.number))
    .limit(CATCH_UP_DECISIONS);
  return rows.map(({ number, decidedAt, ...row }) => ({
    ...row,
    key: decisionKey(number),
    // Never null past proposed: the database holds a decided one to its day.
    decidedAt: decidedAt!,
  }));
}

async function lastRetro(db: Executor, { workspaceId, readerId }: Reader) {
  const [row] = await db
    .select({
      id: retros.id,
      boardName: projects.name,
      subjectName: sql<string>`coalesce(${cycles.name}, ${milestones.name}, '')`,
      createdAt: retros.createdAt,
    })
    .from(retros)
    .innerJoin(projects, eq(projects.id, retros.projectId))
    .leftJoin(cycles, eq(cycles.id, retros.cycleId))
    .leftJoin(milestones, eq(milestones.id, retros.milestoneId))
    .where(and(eq(retros.workspaceId, workspaceId), projectRowVisibleTo(readerId)))
    .orderBy(desc(retros.createdAt), desc(retros.id))
    .limit(1);
  if (!row) return null;
  const cards = await tryNextOf(db, workspaceId, [row.id]);
  return { ...row, tryNext: cards.get(row.id) ?? [] };
}

async function unassigned(db: Executor, { workspaceId, readerId }: Reader) {
  const rows = await db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      priority: issues.priority,
      boardKey: projects.key,
      boardName: projects.name,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        isNull(issues.assigneeId),
        isNull(issues.triageEnteredAt),
        sql`${issues.status} not in ${closedStatusList}`,
        eq(projects.archived, false),
        projectRowVisibleTo(readerId),
      ),
    )
    // Most pressing first (the priorities run from none to urgent), then the oldest.
    .orderBy(desc(issues.priority), asc(issues.createdAt), asc(issues.id))
    .limit(CATCH_UP_UNASSIGNED);
  return rows.map(({ number, boardKey, ...row }) => ({ ...row, key: `${boardKey}-${number}` }));
}

function handoverNotes(db: Executor, { workspaceId }: Reader, now: Date) {
  return db
    .select({
      id: posts.id,
      authorName: users.name,
      body: posts.body,
      createdAt: posts.createdAt,
    })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.authorId))
    .where(
      and(
        eq(posts.workspaceId, workspaceId),
        eq(posts.kind, 'handover'),
        gte(posts.createdAt, new Date(now.getTime() - HANDOVER_NOTES_DAYS * DAY_MS)),
      ),
    )
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(CATCH_UP_NOTES);
}

export async function newcomerCatchUp(db: Executor, reader: Reader): Promise<NewcomerCatchUp> {
  const now = new Date();
  const [isOffered, agreed, decided, retro, waiting, coming, notes] = await Promise.all([
    offered(db, reader, now),
    readableCharter(db, reader),
    lastDecisions(db, reader),
    lastRetro(db, reader),
    unassigned(db, reader),
    meetingsAhead(db, reader.workspaceId, { limit: CATCH_UP_MEETINGS }),
    handoverNotes(db, reader, now),
  ]);
  return {
    offered: isOffered,
    charter: agreed,
    decisions: decided,
    lastRetro: retro,
    unassigned: waiting,
    meetings: coming,
    handovers: notes,
  };
}
