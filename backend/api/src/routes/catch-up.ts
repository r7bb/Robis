import {
  boardVisibleTo,
  channelMutes,
  channelReads,
  channels,
  type Database,
} from '@robis/database';
import { CATCH_UP_DAYS_MAX, CLOSED_STATUSES, contracts, UNREAD_SHOWN_MAX } from '@robis/shared';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { currentUser, requireAuth, requirePicture } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { waitingCount } from './chat-reads.ts';
import { readableWorkspaces, uuidArray } from './overview.ts';

/** A card read on each visit to the home: plenty for that, not for a loop. */
const CATCH_UPS_PER_MINUTE = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Issues a catch-up lists: a card's worth, newest first. */
const ISSUES_SHOWN = 20;
/** Issues looked at to find them: those touched most recently since the moment. */
const ISSUES_LOOKED_AT = 200;
/** Issues with new comments a catch-up lists. */
const COMMENTED_SHOWN = 10;
/** Rooms with messages waiting a catch-up lists. */
const ROOMS_SHOWN = 12;
/** Finished one way or the other: what a move there is said as. */
const CLOSED = new Set<string>(CLOSED_STATUSES);

type TouchedRow = {
  id: string;
  workspaceId: string;
  key: string;
  title: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'CANCELED';
  createdAt: Date | string;
  createdBy: string;
  creatorName: string | null;
  movedAt: Date | string | null;
  moverId: string | null;
  moverName: string | null;
};

type CommentedRow = {
  issueId: string;
  workspaceId: string;
  key: string;
  title: string;
  count: number;
  commentId: string;
  actorName: string | null;
  at: Date | string;
};

type Change = { change: 'created' | 'moved' | 'closed'; actorName: string | null; at: Date };

/**
 * What someone else did to an issue since the moment, or null when it was
 * only you (or only an edit). Its latest move counts when another made it;
 * filing it counts when another filed it. Finishing it outranks filing it,
 * and filing it outranks a move to another open column.
 */
function changeOf(row: TouchedRow, me: string, since: Date): Change | null {
  const movedAt = row.movedAt ? new Date(row.movedAt) : null;
  const createdAt = new Date(row.createdAt);
  const moved = movedAt !== null && movedAt > since && row.moverId !== me;
  const filed = createdAt > since && row.createdBy !== me;
  if (moved && CLOSED.has(row.status)) {
    return { change: 'closed', actorName: row.moverName, at: movedAt };
  }
  if (filed) return { change: 'created', actorName: row.creatorName, at: createdAt };
  if (moved) return { change: 'moved', actorName: row.moverName, at: movedAt };
  return null;
}

/**
 * Issues touched since the moment on an active board `me` may read, each with its latest
 * status move from the trail (one probe of the partial index on moves).
 * Waiting in triage is not on a board yet.
 */
function touchedIssues(db: Database, ids: readonly string[], me: string, since: Date) {
  return db.execute<TouchedRow>(sql`
    SELECT i.id, i.workspace_id AS "workspaceId", p.key || '-' || i.number AS key, i.title,
           i.status, i.created_at AS "createdAt", i.created_by AS "createdBy",
           creator.name AS "creatorName", m.at AS "movedAt", m.actor_id AS "moverId",
           mover.name AS "moverName"
    FROM issues i
    JOIN projects p ON p.id = i.project_id AND NOT p.archived
    LEFT JOIN LATERAL (
      SELECT a.created_at AS at, a.actor_id FROM audit_events a
       WHERE a.workspace_id = i.workspace_id AND a.entity_id = i.id
         AND a.event_type = 'issue.status_changed'
       ORDER BY a.seq DESC LIMIT 1
    ) m ON true
    LEFT JOIN users creator ON creator.id = i.created_by
    LEFT JOIN users mover ON mover.id = m.actor_id
    WHERE i.workspace_id = ANY(${uuidArray(ids)})
      AND i.updated_at > ${since.toISOString()}::timestamptz
      AND i.triage_entered_at IS NULL
      AND ${boardVisibleTo(me, sql`i.project_id`)}
    ORDER BY i.updated_at DESC
    LIMIT ${ISSUES_LOOKED_AT}`);
}

/**
 * Others' comments since the moment on issues you are assigned or watch,
 * one row per issue with how many and the newest, newest first. Only who
 * and on which issue, never what a comment said.
 */
function commentedIssues(db: Database, ids: readonly string[], me: string, since: Date) {
  return db.execute<CommentedRow>(sql`
    SELECT c.issue_id AS "issueId", i.workspace_id AS "workspaceId",
           p.key || '-' || i.number AS key, i.title, count(*)::int AS count,
           (array_agg(c.id ORDER BY c.created_at DESC, c.id DESC))[1] AS "commentId",
           (array_agg(u.name ORDER BY c.created_at DESC, c.id DESC))[1] AS "actorName",
           max(c.created_at) AS at
    FROM comments c
    JOIN issues i ON i.id = c.issue_id
    JOIN projects p ON p.id = i.project_id AND NOT p.archived
    LEFT JOIN users u ON u.id = c.author_id
    WHERE c.workspace_id = ANY(${uuidArray(ids)})
      AND c.created_at > ${since.toISOString()}::timestamptz
      AND c.author_id <> ${me}
      AND ${boardVisibleTo(me, sql`i.project_id`)}
      AND (i.assignee_id = ${me} OR EXISTS (
        SELECT 1 FROM issue_watchers w WHERE w.user_id = ${me} AND w.issue_id = c.issue_id
      ))
    GROUP BY c.issue_id, i.workspace_id, p.key, i.number, i.title
    ORDER BY max(c.created_at) DESC
    LIMIT ${COMMENTED_SHOWN}`);
}

/** Rooms not muted with messages waiting, as the chat counts them: most waiting first. */
async function waitingRooms(db: Database, ids: readonly string[], me: string) {
  const rows = await db
    .select({
      channelId: channels.id,
      workspaceId: channels.workspaceId,
      name: channels.name,
      unread: waitingCount(me),
    })
    .from(channels)
    .leftJoin(
      channelReads,
      and(eq(channelReads.channelId, channels.id), eq(channelReads.userId, me)),
    )
    .leftJoin(
      channelMutes,
      and(eq(channelMutes.channelId, channels.id), eq(channelMutes.userId, me)),
    )
    .where(and(inArray(channels.workspaceId, [...ids]), isNull(channelMutes.userId)));
  return rows
    .filter((row) => row.unread > 0)
    .map((row) => ({ ...row, unread: Math.min(row.unread, UNREAD_SHOWN_MAX) }))
    .sort((a, b) => b.unread - a.unread || a.name.localeCompare(b.name))
    .slice(0, ROOMS_SHOWN);
}

/**
 * Catch me up (the home): across every workspace you may see into, what
 * others did since a moment you name, at most a week back. Every role may
 * read issues, comments and rooms, so nothing here is more than a member
 * already sees; and nothing you did yourself is news to you.
 */
export async function catchUpRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  // Heavier than the overview (it reads every workspace you are in), so asked at most twice a second on average.
  const catchUpLimit = rateLimit({
    name: 'catch-up',
    limit: CATCH_UPS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['workspaces.catchUp'],
    { preHandler: [requireAuth, requirePicture, catchUpLimit] },
    async (request, { query }) => {
      const user = currentUser(request);
      const now = Date.now();
      const asked = new Date(query.since).getTime();
      const since = new Date(Math.min(Math.max(asked, now - CATCH_UP_DAYS_MAX * DAY_MS), now));

      const mine = await readableWorkspaces(db, user);
      if (mine.length === 0) return { since, issues: [], comments: [], rooms: [] };
      const ids = mine.map((w) => w.id);
      const nameOf = new Map(mine.map((w) => [w.id, w.name]));
      const where = (workspaceId: string) => ({
        workspaceId,
        workspaceName: nameOf.get(workspaceId) ?? '',
      });

      const [touched, commented, rooms] = await Promise.all([
        touchedIssues(db, ids, user.id, since),
        commentedIssues(db, ids, user.id, since),
        waitingRooms(db, ids, user.id),
      ]);

      const issues = [...touched]
        .flatMap((row) => {
          const change = changeOf(row, user.id, since);
          if (!change) return [];
          const { id, key, title, status, workspaceId } = row;
          return [{ id, key, title, status, ...where(workspaceId), ...change }];
        })
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, ISSUES_SHOWN);

      return {
        since,
        issues,
        comments: [...commented].map((row) => ({
          ...row,
          ...where(row.workspaceId),
          at: new Date(row.at),
        })),
        rooms: rooms.map((room) => ({ ...room, ...where(room.workspaceId) })),
      };
    },
  );
}
