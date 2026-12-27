import {
  auditEvents,
  boardVisibleTo,
  type Executor,
  issueBlocks,
  issues,
  projectRowVisibleTo,
  projects,
} from '@robis/database';
import { AWAITING_STATUS } from '@robis/shared';
import { and, asc, desc, eq, inArray, ne, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type StatusMove, statusAt } from '../issues/status-stretches.ts';
import {
  type Asked,
  firstOfEach,
  type Item,
  itemOf,
  payloadOf,
  textField,
  within,
} from './items.ts';

/**
 * The contribution record's issue categories, read from the audit trail:
 * finished, filed, reviews and unblocked. Each issue is joined as it is
 * now, within the workspace; an issue deleted since drops out.
 */

const issueKey = sql<string>`${projects.key} || '-' || ${issues.number}`;

type IssueEvent = {
  at: Date;
  payload: string;
  issueId: string;
  key: string;
  title: string;
};

/** Events of one kind on the workspace's issues in the period, newest first. */
function issueEvents(
  db: Executor,
  asked: Asked,
  eventType: string,
  where: SQL | undefined,
): Promise<IssueEvent[]> {
  return db
    .select({
      at: auditEvents.createdAt,
      payload: auditEvents.payload,
      issueId: issues.id,
      key: issueKey,
      title: issues.title,
    })
    .from(auditEvents)
    .innerJoin(
      issues,
      and(eq(issues.id, auditEvents.entityId), eq(issues.workspaceId, auditEvents.workspaceId)),
    )
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(auditEvents.workspaceId, asked.workspaceId),
        eq(auditEvents.eventType, eventType),
        within(auditEvents.createdAt, asked),
        // Only issues on boards the reader may read (board-access.ts).
        projectRowVisibleTo(asked.viewerId),
        where,
      ),
    )
    .orderBy(desc(auditEvents.seq));
}

function issueItem(event: IssueEvent, kind: string | null = null): Item {
  return itemOf(
    event.at,
    { type: 'issue', id: event.issueId, key: event.key, title: event.title },
    kind,
  );
}

/**
 * Issues finished: moved to Done in the period while assigned to them (as
 * the issue is assigned now), each once, at its latest such move.
 */
export async function finishedOf(db: Executor, asked: Asked): Promise<Item[]> {
  const moves = await issueEvents(
    db,
    asked,
    'issue.status_changed',
    eq(issues.assigneeId, asked.subjectId),
  );
  const done = moves.filter((move) => textField(payloadOf(move.payload), 'to') === 'DONE');
  return firstOfEach(done, (move) => move.issueId).map((move) => issueItem(move));
}

/** Issues filed: created by them in the period. */
export async function filedOf(db: Executor, asked: Asked): Promise<Item[]> {
  const created = await issueEvents(
    db,
    asked,
    'issue.created',
    eq(auditEvents.actorId, asked.subjectId),
  );
  return created.map((event) => issueItem(event));
}

/** Someone else's issue: assigned, and not to them. */
function othersIssue(asked: Asked): SQL {
  return and(eq(auditEvents.actorId, asked.subjectId), ne(issues.assigneeId, asked.subjectId))!;
}

/**
 * Reviews: on someone else's issue while it was In review, a comment of
 * theirs, a move of theirs out of review, or their approval.
 */
export async function reviewsOf(db: Executor, asked: Asked): Promise<Item[]> {
  const [moves, approvals, comments] = await Promise.all([
    issueEvents(db, asked, 'issue.status_changed', othersIssue(asked)),
    issueEvents(db, asked, 'issue.approved', othersIssue(asked)),
    reviewComments(db, asked),
  ]);
  const movedOn = moves
    .filter((move) => textField(payloadOf(move.payload), 'from') === AWAITING_STATUS)
    .map((move) => issueItem(move, 'moved'));
  return [...comments, ...movedOn, ...approvals.map((event) => issueItem(event, 'approved'))];
}

/** Their comments in the period on someone else's issue, while it was In review. */
async function reviewComments(db: Executor, asked: Asked): Promise<Item[]> {
  const written = await db
    .select({ at: auditEvents.createdAt, payload: auditEvents.payload })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, asked.workspaceId),
        eq(auditEvents.eventType, 'comment.created'),
        eq(auditEvents.actorId, asked.subjectId),
        within(auditEvents.createdAt, asked),
      ),
    )
    .orderBy(desc(auditEvents.seq));
  const onIssue = written.flatMap(({ at, payload }) => {
    const issueId = textField(payloadOf(payload), 'issueId');
    return issueId ? [{ at, issueId }] : [];
  });
  const ids = [...new Set(onIssue.map((comment) => comment.issueId))];
  if (ids.length === 0) return [];
  const [theirs, moves] = await Promise.all([
    othersIssues(db, asked, ids),
    statusMoves(db, asked.workspaceId, ids),
  ]);
  return onIssue.flatMap(({ at, issueId }) => {
    const issue = theirs.get(issueId);
    if (!issue || statusAt(moves.get(issueId) ?? [], at, issue.status) !== AWAITING_STATUS) {
      return [];
    }
    return [
      itemOf(at, { type: 'issue', id: issueId, key: issue.key, title: issue.title }, 'comment'),
    ];
  });
}

/** Of these issues, those assigned to someone other than them, as they are now. */
async function othersIssues(db: Executor, asked: Asked, ids: string[]) {
  const rows = await db
    .select({ id: issues.id, key: issueKey, title: issues.title, status: issues.status })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, asked.workspaceId),
        inArray(issues.id, ids),
        ne(issues.assigneeId, asked.subjectId),
        projectRowVisibleTo(asked.viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

/** Every status move of these issues, in trail order, by issue. */
async function statusMoves(
  db: Executor,
  workspaceId: string,
  ids: string[],
): Promise<Map<string, StatusMove[]>> {
  const rows = await db
    .select({
      issueId: auditEvents.entityId,
      at: auditEvents.createdAt,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.eventType, 'issue.status_changed'),
        inArray(auditEvents.entityId, ids),
      ),
    )
    .orderBy(asc(auditEvents.seq));
  const byIssue = new Map<string, StatusMove[]>();
  for (const { issueId, at, payload } of rows) {
    const read = payloadOf(payload);
    const move = { at, from: textField(read, 'from'), to: textField(read, 'to') };
    byIssue.set(issueId, [...(byIssue.get(issueId) ?? []), move]);
  }
  return byIssue;
}

/**
 * Unblocked: of the issues they finished, those another issue was waiting
 * on (one not assigned to them), so finishing it let someone else go on.
 */
export async function unblockedOf(
  db: Executor,
  asked: Asked,
  finished: readonly Item[],
): Promise<Item[]> {
  const ids = finished.flatMap((item) => (item.ref.type === 'issue' ? [item.ref.id] : []));
  if (ids.length === 0) return [];
  const waiting = alias(issues, 'waiting');
  const rows = await db
    .selectDistinct({ blockerId: issueBlocks.blockerId })
    .from(issueBlocks)
    .innerJoin(
      waiting,
      and(eq(waiting.id, issueBlocks.blockedId), eq(waiting.workspaceId, issueBlocks.workspaceId)),
    )
    .where(
      and(
        eq(issueBlocks.workspaceId, asked.workspaceId),
        inArray(issueBlocks.blockerId, ids),
        sql`${waiting.assigneeId} is distinct from ${asked.subjectId}`,
        // An issue waiting on a private board the reader is not on says nothing here.
        boardVisibleTo(asked.viewerId, waiting.projectId),
      ),
    );
  const blockers = new Set(rows.map((row) => row.blockerId));
  return finished.filter((item) => item.ref.type === 'issue' && blockers.has(item.ref.id));
}
