import {
  auditEvents,
  boardVisibleTo,
  decisionChatSources,
  decisionFollows,
  decisionOptions,
  decisions,
  type Executor,
  mayReadBoard,
  seatOwnerOf,
  users,
} from '@robis/database';
import {
  type DecisionActor,
  type DecisionState,
  decisionKey,
  decisionState,
  isChatMessageLink,
  isChatProvider,
  mayActOnDecision,
  mayDissent,
  mayKeepDecision,
  seatToday,
} from '@robis/shared';
import { and, asc, eq, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isObserverSeat } from '../course/store.ts';
import { ApiError } from '../errors.ts';
import { dissentOf } from './dissent.ts';
import { type SourceView, sourcesFor } from './sources.ts';
import { type DecisionVerification, verifyDecision } from './verify.ts';

/** Audit entries a decision's page shows at most. */
const HISTORY_SHOWN = 100;

const owner = alias(users, 'decision_owner');
const proposer = alias(users, 'decision_proposer');
const decider = alias(users, 'decision_decider');

export type DecisionRow = typeof decisions.$inferSelect;

/** A decision's state, read from its row: the status column mirrors it. */
function stateOf(row: Pick<DecisionRow, 'decidedAt' | 'supersededById' | 'status'>) {
  return decisionState({
    decidedAt: row.decidedAt,
    supersededById: row.supersededById,
    replacedHow: row.status === 'reversed' ? 'reverse' : 'supersede',
  });
}

/** The columns a list shows, with its owner's name. */
const SUMMARY = {
  id: decisions.id,
  number: decisions.number,
  title: decisions.title,
  statement: decisions.statement,
  status: decisions.status,
  confidence: decisions.confidence,
  projectId: decisions.projectId,
  ownerId: decisions.ownerId,
  ownerName: owner.name,
  ownerSeatId: decisions.ownerSeatId,
  proposedById: decisions.proposedById,
  decidedAt: decisions.decidedAt,
  revisitOn: decisions.revisitOn,
  createdAt: decisions.createdAt,
  updatedAt: decisions.updatedAt,
};

/** A summary row as the API sends it, with its key. */
export const summaryOf = <T extends { number: number }>(row: T) => ({
  ...row,
  key: decisionKey(row.number),
});

/**
 * The board a decision is on, or was on: a private board since deleted
 * leaves its id in `former_board_id`, so its decisions stay its people's.
 */
const decisionBoardOf = sql`coalesce(${decisions}.project_id, ${decisions}.former_board_id)`;

/**
 * A decision kept on a private board is that board's (`board-access.ts`):
 * read only by its people. Every read of a decision for someone adds this.
 */
export const decisionVisibleTo = (viewerId: string) => boardVisibleTo(viewerId, decisionBoardOf);

/**
 * Someone on no private board: no account has this id (ids are random),
 * so it matches no board's people.
 */
const NO_ONE = '00000000-0000-0000-0000-000000000000';

/**
 * A decision anyone who may read decisions here may read: on no board, or
 * on a board that is not private. Never one a private board kept, even
 * after that board was deleted (`former_board_id`). For what everyone in
 * the workspace reads, such as minutes, and for the public record.
 */
export const decisionOpenToAll = () => decisionVisibleTo(NO_ONE);

/**
 * Decisions with their owners' names, where `where` holds (scoped by the
 * caller) and `viewerId` may read them.
 */
export function summaries(db: Executor, where: SQL | undefined, viewerId: string) {
  return db
    .select(SUMMARY)
    .from(decisions)
    .leftJoin(owner, eq(owner.id, decisions.ownerId))
    .where(and(where, decisionVisibleTo(viewerId)));
}

/** This workspace's decision that `viewerId` may read, or a 404 for any other. */
export async function decisionIn(
  db: Executor,
  workspaceId: string,
  decisionId: string,
  viewerId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<DecisionRow & { state: DecisionState }> {
  const query = db
    .select()
    .from(decisions)
    .where(
      and(
        eq(decisions.id, decisionId),
        eq(decisions.workspaceId, workspaceId),
        decisionVisibleTo(viewerId),
      ),
    );
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Decision not found');
  return { ...row, state: stateOf(row) };
}

/** A linked decision named by key and title, in this workspace. */
async function linkOf(
  db: Executor,
  workspaceId: string,
  decisionId: string | null,
  viewerId: string,
) {
  if (!decisionId) return null;
  const [row] = await db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      replaceKind: decisions.replaceKind,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.id, decisionId),
        eq(decisions.workspaceId, workspaceId),
        decisionVisibleTo(viewerId),
      ),
    );
  return row ? { ...row, key: decisionKey(row.number) } : null;
}

/** The decision's audit trail, oldest first, with who did each step. */
async function historyOf(db: Executor, workspaceId: string, decisionId: string) {
  const rows = await db
    .select({
      seq: auditEvents.seq,
      eventType: auditEvents.eventType,
      at: auditEvents.createdAt,
      actorId: auditEvents.actorId,
      actorName: users.name,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'decision'),
        eq(auditEvents.entityId, decisionId.toLowerCase()),
      ),
    )
    .orderBy(asc(auditEvents.seq))
    .limit(HISTORY_SHOWN);
  return rows.map((row) => ({ ...row, actorName: row.actorName ?? null }));
}

/** Kinds of source that sit on a board: an issue, or a comment on one. */
const ON_A_BOARD = new Set(['issue', 'comment']);

/**
 * The board as it was when this was decided (Rewind, R6), for its page to
 * link to: its own board, or else that of the first issue (or comment on
 * one) it came from that this reader is shown, at the moment of its
 * `decision.decided` event, so the board rewound to then has the decision
 * in it and nothing after. Null while it is proposed, with no board, or
 * with one the reader may not read now (`board-access.ts`).
 */
async function boardWhenDecided(
  db: Executor,
  workspaceId: string,
  row: Pick<DecisionRow, 'decidedAt' | 'projectId'>,
  sources: readonly SourceView[],
  verification: DecisionVerification | null,
  viewerId: string,
) {
  if (!row.decidedAt) return null;
  const fromSource = sources.find(
    (source) => source.state === 'shown' && ON_A_BOARD.has(source.kind) && source.projectId,
  )?.projectId;
  const board = row.projectId ?? fromSource ?? null;
  if (!board || !(await mayReadBoard(db, workspaceId, board, viewerId))) return null;
  return { projectId: board, at: verification?.event?.at ?? row.decidedAt };
}

/**
 * Whether this reader is the course's observer here, who reads a team's
 * decisions and takes no part in them. Asked only of a person who is a guest.
 */
export async function readerObserves(db: Executor, workspaceId: string, reader: DecisionActor) {
  if (reader.agent || reader.role !== 'GUEST') return false;
  return isObserverSeat(db, workspaceId, reader.id);
}

/** What this reader may do to the decision, as the page offers it. */
function mayOf(
  row: DecisionRow & { state: DecisionState },
  reader: DecisionActor,
  observer: boolean,
) {
  const people = { ownerId: row.ownerId, proposedById: row.proposedById };
  const may = (action: Parameters<typeof mayActOnDecision>[3]) =>
    mayActOnDecision(row.state, people, reader, action);
  const keeps = mayKeepDecision(people, reader);
  return {
    edit: may('edit'),
    // Its owner: whoever keeps it, or whoever proposed it while it has none.
    changeOwner: keeps || mayKeepDecision(people, reader, { naming: true }),
    // Its day to look again: as its words while proposed, then whoever keeps it.
    changeRevisit: keeps || may('edit'),
    decide: may('decide'),
    supersede: may('supersede'),
    addSource: may('add_source'),
    follow: may('follow'),
    dissent: mayDissent(row.state, { role: reader.role, agent: reader.agent, observer }),
  };
}

/**
 * The Slack or Discord message a decision was recorded from (X3): which app
 * and the link back, built from ids when it was recorded and checked again
 * here, so only Slack's or Discord's own pages are ever linked.
 */
async function chatSourceOf(db: Executor, workspaceId: string, decisionId: string) {
  const [row] = await db
    .select({ provider: decisionChatSources.provider, link: decisionChatSources.link })
    .from(decisionChatSources)
    .where(
      and(
        eq(decisionChatSources.workspaceId, workspaceId),
        eq(decisionChatSources.decisionId, decisionId),
      ),
    );
  if (!row || !isChatProvider(row.provider)) return null;
  const link = row.link && isChatMessageLink(row.provider, row.link) ? row.link : null;
  return { provider: row.provider, link };
}

/**
 * One decision as its page shows it to this reader: its words and options,
 * the sources they may read, its history, whether its words still match
 * what was decided, and what they may do to it.
 */
export async function decisionDetail(
  db: Executor,
  workspaceId: string,
  decisionId: string,
  reader: DecisionActor,
) {
  const row = await decisionIn(db, workspaceId, decisionId, reader.id);
  const [names] = await db
    .select({ ownerName: owner.name, proposedByName: proposer.name, decidedByName: decider.name })
    .from(decisions)
    .leftJoin(owner, eq(owner.id, decisions.ownerId))
    .leftJoin(proposer, eq(proposer.id, decisions.proposedById))
    .leftJoin(decider, eq(decider.id, decisions.decidedById))
    .where(and(eq(decisions.id, row.id), eq(decisions.workspaceId, workspaceId)));
  const observer = await readerObserves(db, workspaceId, reader);
  const [options, sources, history, dissent, verification, replaces, replacedBy, [following]] =
    await Promise.all([
      db
        .select({
          id: decisionOptions.id,
          position: decisionOptions.position,
          label: decisionOptions.label,
          chosen: decisionOptions.chosen,
          reason: decisionOptions.reason,
        })
        .from(decisionOptions)
        .where(
          and(eq(decisionOptions.decisionId, row.id), eq(decisionOptions.workspaceId, workspaceId)),
        )
        .orderBy(asc(decisionOptions.position)),
      sourcesFor(db, workspaceId, row.id, reader),
      historyOf(db, workspaceId, row.id),
      dissentOf(db, workspaceId, row.id, { observer }),
      verifyDecision(db, workspaceId, row.id),
      linkOf(db, workspaceId, row.replacesId, reader.id),
      linkOf(db, workspaceId, row.supersededById, reader.id),
      db
        .select({ userId: decisionFollows.userId })
        .from(decisionFollows)
        .where(
          and(
            eq(decisionFollows.decisionId, row.id),
            eq(decisionFollows.userId, reader.id),
            eq(decisionFollows.workspaceId, workspaceId),
          ),
        ),
    ]);
  return {
    decision: {
      ...summaryOf({
        id: row.id,
        number: row.number,
        title: row.title,
        statement: row.statement,
        status: row.state,
        confidence: row.confidence,
        projectId: row.projectId,
        ownerId: row.ownerId,
        ownerName: names?.ownerName ?? null,
        ownerSeatId: row.ownerSeatId,
        proposedById: row.proposedById,
        decidedAt: row.decidedAt,
        revisitOn: row.revisitOn,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }),
      rationale: row.rationale,
      proposedByName: names?.proposedByName ?? null,
      decidedById: row.decidedById,
      decidedByName: names?.decidedByName ?? null,
      replaces:
        replaces && row.replaceKind
          ? { id: replaces.id, key: replaces.key, title: replaces.title, how: row.replaceKind }
          : null,
      replacedBy: replacedBy
        ? { id: replacedBy.id, key: replacedBy.key, title: replacedBy.title }
        : null,
      ownerSeat: await seatOwnerOf(db, workspaceId, row.ownerSeatId, seatToday()),
    },
    options,
    sources,
    chatSource: await chatSourceOf(db, workspaceId, row.id),
    history,
    dissent,
    verification: verification ?? { state: 'proposed' as const, event: null },
    boardWhenDecided: await boardWhenDecided(
      db,
      workspaceId,
      row,
      sources,
      verification,
      reader.id,
    ),
    following: following !== undefined,
    may: mayOf(row, reader, observer),
  };
}
