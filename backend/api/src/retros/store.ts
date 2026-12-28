import {
  boardVisibleTo,
  cycles,
  decisions,
  type Executor,
  issues,
  milestones,
  projects,
  retroCards,
  retros,
  retroVotes,
  users,
} from '@robis/database';
import {
  decisionKey,
  isUuid,
  mayActOnRetro,
  type RetroActor,
  type RetroSubjectKind,
} from '@robis/shared';
import { and, asc, count, desc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { decisionVisibleTo } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';

/**
 * Reading retrospectives: one by id, kept to its workspace and to a board
 * the reader may read; a board's list; and one with its cards as a reader
 * sees it, with the issues and decisions its cards became where the
 * reader may read them.
 */

const creator = alias(users, 'retro_creator');
const closer = alias(users, 'retro_closer');

export type RetroRow = typeof retros.$inferSelect;

/** A retrospective's reader: who, and what `mayActOnRetro` needs to know of them. */
export type RetroReader = { id: string; actor: RetroActor };

/** What a retrospective looks back on, from its row. */
function subjectOf(row: Pick<RetroRow, 'cycleId' | 'milestoneId'>): {
  subjectKind: RetroSubjectKind;
  subjectId: string;
} {
  return row.cycleId
    ? { subjectKind: 'cycle', subjectId: row.cycleId }
    : { subjectKind: 'milestone', subjectId: row.milestoneId! };
}

/**
 * A retrospective here that `viewerId` may read, its row locked as asked; one in another workspace, on a private board they are not on, or
 * not there at all is the same 404.
 */
export async function retroIn(
  db: Executor,
  workspaceId: string,
  retroId: string,
  viewerId: string,
  { lock }: { lock?: 'update' | 'share' } = {},
): Promise<RetroRow> {
  if (!isUuid(retroId)) throw ApiError.notFound('Retrospective not found');
  const query = db
    .select()
    .from(retros)
    .where(
      and(
        eq(retros.id, retroId),
        eq(retros.workspaceId, workspaceId),
        boardVisibleTo(viewerId, retros.projectId),
      ),
    );
  const [row] = lock ? await query.for(lock) : await query;
  if (!row) throw ApiError.notFound('Retrospective not found');
  return row;
}

/** The summary columns, its subject's name from its cycle or milestone. */
const SUMMARY = {
  id: retros.id,
  projectId: retros.projectId,
  cycleId: retros.cycleId,
  milestoneId: retros.milestoneId,
  subjectName: sql<string>`coalesce(${cycles.name}, ${milestones.name}, '')`,
  createdAt: retros.createdAt,
  closedAt: retros.closedAt,
};

/** Each retrospective's number of cards, by id. */
async function cardCounts(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ retroId: retroCards.retroId, n: count() })
    .from(retroCards)
    .where(and(eq(retroCards.workspaceId, workspaceId), inArray(retroCards.retroId, ids)))
    .groupBy(retroCards.retroId);
  return new Map(rows.map((row) => [row.retroId, row.n]));
}

/** A summary row as the API sends it. */
function summaryOf(row: Awaited<ReturnType<typeof summaryRows>>[number], cards: number) {
  const { cycleId, milestoneId, ...rest } = row;
  return { ...rest, ...subjectOf({ cycleId, milestoneId }), cards };
}

function summaryRows(db: Executor, where: SQL | undefined) {
  return db
    .select(SUMMARY)
    .from(retros)
    .leftJoin(cycles, eq(cycles.id, retros.cycleId))
    .leftJoin(milestones, eq(milestones.id, retros.milestoneId))
    .where(where)
    .orderBy(desc(retros.createdAt), asc(retros.id));
}

/** A board's retrospectives, newest first; the caller has checked the board is the reader's. */
export async function retrosOfBoard(db: Executor, workspaceId: string, projectId: string) {
  const rows = await summaryRows(
    db,
    and(eq(retros.workspaceId, workspaceId), eq(retros.projectId, projectId)),
  );
  const counts = await cardCounts(
    db,
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => summaryOf(row, counts.get(row.id) ?? 0));
}

/** The +1s on each card: how many, and whether one is the reader's. */
async function votesOn(db: Executor, workspaceId: string, cardIds: string[], viewerId: string) {
  if (cardIds.length === 0) return new Map<string, { votes: number; mine: boolean }>();
  const rows = await db
    .select({
      cardId: retroVotes.cardId,
      votes: count(),
      mine: sql<boolean>`bool_or(${retroVotes.userId} = ${viewerId})`,
    })
    .from(retroVotes)
    .where(and(eq(retroVotes.workspaceId, workspaceId), inArray(retroVotes.cardId, cardIds)))
    .groupBy(retroVotes.cardId);
  return new Map(rows.map((row) => [row.cardId, { votes: row.votes, mine: Boolean(row.mine) }]));
}

/** The keys of the issues cards became, those the reader may read. */
async function issueKeys(db: Executor, workspaceId: string, ids: string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: issues.id, number: issues.number, key: projects.key })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        inArray(issues.id, ids),
        boardVisibleTo(viewerId, issues.projectId),
      ),
    );
  return new Map(rows.map((row) => [row.id, `${row.key}-${row.number}`]));
}

/** The keys of the decisions cards became, those the reader may read. */
async function decisionKeys(db: Executor, workspaceId: string, ids: string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: decisions.id, number: decisions.number })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        inArray(decisions.id, ids),
        decisionVisibleTo(viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.id, decisionKey(row.number)]));
}

/** A card's link to what it became, if the reader may read it. */
const linkTo = (id: string | null, keys: Map<string, string>) => {
  const key = id ? keys.get(id) : undefined;
  return id && key ? { id, key } : null;
};

async function cardsOf(db: Executor, workspaceId: string, retroId: string, viewerId: string) {
  const rows = await db
    .select({
      id: retroCards.id,
      column: retroCards.column,
      body: retroCards.body,
      authorId: retroCards.authorId,
      authorName: users.name,
      createdAt: retroCards.createdAt,
      issueId: retroCards.issueId,
      decisionId: retroCards.decisionId,
    })
    .from(retroCards)
    .leftJoin(users, eq(users.id, retroCards.authorId))
    .where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.retroId, retroId)))
    .orderBy(asc(retroCards.createdAt), asc(retroCards.id));
  const ids = (pick: (row: (typeof rows)[number]) => string | null) =>
    rows.map(pick).filter((id): id is string => id !== null);
  const [votes, issueKeysOf, decisionKeysOf] = await Promise.all([
    votesOn(
      db,
      workspaceId,
      rows.map((row) => row.id),
      viewerId,
    ),
    issueKeys(
      db,
      workspaceId,
      ids((row) => row.issueId),
      viewerId,
    ),
    decisionKeys(
      db,
      workspaceId,
      ids((row) => row.decisionId),
      viewerId,
    ),
  ]);
  return rows.map(({ issueId, decisionId, ...card }) => ({
    ...card,
    votes: votes.get(card.id)?.votes ?? 0,
    votedByMe: votes.get(card.id)?.mine ?? false,
    issue: linkTo(issueId, issueKeysOf),
    decision: linkTo(decisionId, decisionKeysOf),
  }));
}

/** One retrospective with its cards, as `reader` sees it, and what they may do. */
export async function retroDetail(
  db: Executor,
  workspaceId: string,
  retroId: string,
  reader: RetroReader,
) {
  const [row] = await summaryRows(
    db,
    and(
      eq(retros.id, retroId),
      eq(retros.workspaceId, workspaceId),
      boardVisibleTo(reader.id, retros.projectId),
    ),
  );
  if (!row) throw ApiError.notFound('Retrospective not found');
  const [names] = await db
    .select({ projectName: projects.name, createdByName: creator.name, closedByName: closer.name })
    .from(retros)
    .innerJoin(projects, eq(projects.id, retros.projectId))
    .leftJoin(creator, eq(creator.id, retros.createdBy))
    .leftJoin(closer, eq(closer.id, retros.closedBy))
    .where(and(eq(retros.id, row.id), eq(retros.workspaceId, workspaceId)));
  const cards = await cardsOf(db, workspaceId, row.id, reader.id);
  const closed = row.closedAt !== null;
  const may = (action: Parameters<typeof mayActOnRetro>[2]) =>
    mayActOnRetro(reader.actor, closed, action);
  return {
    retro: {
      ...summaryOf(row, cards.length),
      projectName: names?.projectName ?? '',
      createdByName: names?.createdByName ?? null,
      closedByName: names?.closedByName ?? null,
    },
    cards,
    may: {
      write: may('write'),
      close: may('close'),
      makeIssue: may('make_issue'),
      makeDecision: may('make_decision'),
    },
  };
}

/**
 * The Try next cards of each of these retrospectives, in the order written:
 * what a team said it would try. One query for them all; the caller has
 * checked the retrospectives are the reader's.
 */
export async function tryNextOf(db: Executor, workspaceId: string, retroIds: readonly string[]) {
  const cards = new Map<string, { id: string; body: string }[]>();
  if (retroIds.length === 0) return cards;
  const rows = await db
    .select({ id: retroCards.id, retroId: retroCards.retroId, body: retroCards.body })
    .from(retroCards)
    .where(
      and(
        eq(retroCards.workspaceId, workspaceId),
        inArray(retroCards.retroId, [...retroIds]),
        eq(retroCards.column, 'try_next'),
      ),
    )
    .orderBy(asc(retroCards.createdAt), asc(retroCards.id));
  for (const { retroId, ...card } of rows) {
    cards.set(retroId, [...(cards.get(retroId) ?? []), card]);
  }
  return cards;
}
