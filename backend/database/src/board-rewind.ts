import {
  type AssigneesBySeq,
  type BoardReplay,
  emptyReplay,
  type RewindEvent,
  replayBoard,
} from '@robis/shared';
import { and, asc, desc, eq, gt, gte, inArray, lte, type SQL, sql } from 'drizzle-orm';
import { type AuditRow, eventHashHolds } from './audit.ts';
import type { Executor } from './index.ts';
import { auditEvents } from './schema.ts';

/**
 * Rewind's reads of the audit trail (R2 to R4): a board's events, the event
 * a moment falls at, who the people named beside events were, and how
 * much changed each day. Every read is of one workspace's chain.
 *
 * A board's events are those about its issues (any issue that is on it, is
 * in its Trash, or was deleted from it, by what the deletion recorded; an
 * issue never moves between boards) and the board's own (a status removed,
 * triage turned off), which change its issues too.
 */

/** Events read per round trip while replaying, to bound memory. */
const REPLAY_BATCH = 2000;

/** Status-setting events, for a column the replay could not know (`withLaterColumns`). */
const COLUMN_EVENTS = ['issue.status_changed', 'issue.triage_declined', 'issue.triage_duplicate'];

/**
 * Every issue that is, or was, on the board, as a subquery of ids. Its
 * tables are aliased, so nothing in it can be read as the caller's column.
 */
function boardIssueIds(workspaceId: string, boardId: string): SQL {
  return sql`(
    select ri_.id from issues ri_
     where ri_.workspace_id = ${workspaceId} and ri_.project_id = ${boardId}
    union
    select rt_.issue_id from trashed_issues rt_
     where rt_.workspace_id = ${workspaceId} and rt_.project_id = ${boardId}
    union
    select re_.entity_id from audit_events re_
     where re_.workspace_id = ${workspaceId} and re_.entity_type = 'issue'
       and re_.event_type in ('issue.created', 'issue.deleted')
       and pg_input_is_valid(re_.payload, 'jsonb')
       and (re_.payload::jsonb ->> 'projectId') = ${boardId}::text
  )`;
}

/** The board's events, as a condition on `audit_events`, named with the table. */
function ofBoard(workspaceId: string, boardId: string): SQL {
  return and(
    eq(auditEvents.workspaceId, workspaceId),
    sql`((${auditEvents}.entity_type = 'issue'
          and ${auditEvents}.entity_id in ${boardIssueIds(workspaceId, boardId)})
      or (${auditEvents}.entity_type = 'project' and ${auditEvents}.entity_id = ${boardId}))`,
  ) as SQL;
}

const asEvent = (row: {
  seq: number;
  createdAt: Date;
  entityType: string;
  entityId: string;
  eventType: string;
  payload: string;
}): RewindEvent => ({ ...row, at: row.createdAt.toISOString() });

const EVENT_FIELDS = {
  seq: auditEvents.seq,
  createdAt: auditEvents.createdAt,
  entityType: auditEvents.entityType,
  entityId: auditEvents.entityId,
  eventType: auditEvents.eventType,
  payload: auditEvents.payload,
};

/** The workspace's last event at or before a moment, or null before its first. */
export async function eventAt(
  db: Executor,
  workspaceId: string,
  at: Date,
): Promise<{ seq: number; hash: string } | null> {
  const [row] = await db
    .select({ seq: auditEvents.seq, hash: auditEvents.hash })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), lte(auditEvents.createdAt, at)))
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  return row ?? null;
}

/**
 * The board replayed from `from` (or its first event) through the
 * workspace's event `throughSeq`, reading its events a batch at a time.
 */
export async function replayBoardFrom(
  db: Executor,
  input: { workspaceId: string; boardId: string; from: BoardReplay | null; throughSeq: number },
): Promise<BoardReplay> {
  let state = input.from ?? emptyReplay(input.boardId);
  let after = state.throughSeq;
  for (;;) {
    const rows = await db
      .select(EVENT_FIELDS)
      .from(auditEvents)
      .where(
        and(
          ofBoard(input.workspaceId, input.boardId),
          gt(auditEvents.seq, after),
          lte(auditEvents.seq, input.throughSeq),
        ),
      )
      .orderBy(asc(auditEvents.seq))
      .limit(REPLAY_BATCH);
    state = replayBoard({ boardId: input.boardId, events: rows.map(asEvent), from: state });
    after = rows.at(-1)?.seq ?? after;
    if (rows.length < REPLAY_BATCH) break;
  }
  return { ...state, throughSeq: Math.max(state.throughSeq, input.throughSeq) };
}

/** How many of the board's events fall after one sequence number and up to another. */
export async function boardEventsBetween(
  db: Executor,
  input: { workspaceId: string; boardId: string; afterSeq: number; throughSeq: number },
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditEvents)
    .where(
      and(
        ofBoard(input.workspaceId, input.boardId),
        gt(auditEvents.seq, input.afterSeq),
        lte(auditEvents.seq, input.throughSeq),
      ),
    );
  return row?.n ?? 0;
}

/** Whether one event of the workspace's trail is one of this board's. */
export async function isBoardEvent(
  db: Executor,
  input: { workspaceId: string; boardId: string; eventId: string },
): Promise<boolean> {
  const [row] = await db
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(and(ofBoard(input.workspaceId, input.boardId), eq(auditEvents.id, input.eventId)))
    .limit(1);
  return row !== undefined;
}

/**
 * Who each of these events gave an issue to: the id in its personal fields,
 * or null where an erasure blanked them (a former member).
 */
export async function assigneesAt(
  db: Executor,
  workspaceId: string,
  seqs: readonly number[],
): Promise<AssigneesBySeq> {
  if (seqs.length === 0) return new Map();
  const rows = await db
    .select({ seq: auditEvents.seq, personal: auditEvents.personal })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), inArray(auditEvents.seq, [...seqs])));
  return new Map(rows.map((row) => [row.seq, assigneeIn(row.personal)]));
}

function assigneeIn(personal: string | null): string | null {
  if (!personal) return null;
  try {
    const fields = JSON.parse(personal) as { assigneeId?: unknown };
    return typeof fields.assigneeId === 'string' ? fields.assigneeId : null;
  } catch {
    return null;
  }
}

/**
 * For issues whose column a replay could not know: the first event after
 * it that set their status, each checked against its own hash, as they lie
 * outside the range the replay verified. A changed one is named.
 */
export async function laterColumnEvents(
  db: Executor,
  workspaceId: string,
  issueIds: readonly string[],
  afterSeq: number,
): Promise<{ events: RewindEvent[]; altered: AuditRow | null }> {
  if (issueIds.length === 0) return { events: [], altered: null };
  const rows = await db
    .selectDistinctOn([auditEvents.entityId])
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'issue'),
        inArray(auditEvents.entityId, [...issueIds]),
        inArray(auditEvents.eventType, COLUMN_EVENTS),
        gt(auditEvents.seq, afterSeq),
      ),
    )
    .orderBy(auditEvents.entityId, asc(auditEvents.seq));
  const altered = rows.find((row) => !eventHashHolds(row)) ?? null;
  return { events: altered ? [] : rows.map(asEvent), altered };
}

/** How many of the board's events each day (UTC) of a period had, days without any left out. */
export async function boardChangesPerDay(
  db: Executor,
  input: { workspaceId: string; boardId: string; from: Date; to: Date },
): Promise<{ day: string; count: number }[]> {
  const day = sql<string>`to_char(${auditEvents}.created_at at time zone 'UTC', 'YYYY-MM-DD')`;
  return db
    .select({ day, count: sql<number>`count(*)::int` })
    .from(auditEvents)
    .where(
      and(
        ofBoard(input.workspaceId, input.boardId),
        gte(auditEvents.createdAt, input.from),
        lte(auditEvents.createdAt, input.to),
      ),
    )
    .groupBy(day)
    .orderBy(day);
}
