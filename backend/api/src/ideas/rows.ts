import { type Database, ideas, ideaVotes, issues, projects, type Tx } from '@robis/database';
import { ideaShipped } from '@robis/shared';
import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

/**
 * Ideas as the feedback page's routes read them, for the team and for the
 * public page alike: each with its votes, its votes in the last day and
 * where its linked issue stands.
 */

/** The issue an idea is linked to, and the one that issue was marked a copy of: both in its workspace. */
const linked = alias(issues, 'linked_issue');
const original = alias(issues, 'original_issue');
const linkedBoard = alias(projects, 'linked_board');

const votesOf =
  sql<number>`(select count(*) from ${ideaVotes} where ${ideaVotes}.idea_id = ${ideas}.id)`.mapWith(
    Number,
  );

/** Its votes in the last day, for the team to see a rush. */
const votesLastDayOf = sql<number>`(select count(*) from ${ideaVotes}
  where ${ideaVotes}.idea_id = ${ideas}.id
    and ${ideaVotes}.created_at > now() - interval '24 hours')`.mapWith(Number);

/**
 * The orders a list is read in: the public page's most wanted first; the
 * team's newest first whatever the votes, so a new idea always reaches them.
 */
const ORDERS = {
  votes: [desc(votesOf), desc(ideas.createdAt)],
  newest: [desc(ideas.createdAt), desc(ideas.id)],
} as const;

/** Ideas matching `where`, each with its votes and where its linked issue stands. */
export async function ideaRows(
  db: Database | Tx,
  where: SQL,
  limit: number,
  order: keyof typeof ORDERS = 'votes',
) {
  const rows = await db
    .select({
      id: ideas.id,
      title: ideas.title,
      details: ideas.details,
      email: ideas.email,
      state: ideas.state,
      createdAt: ideas.createdAt,
      votes: votesOf,
      votesLastDay: votesLastDayOf,
      issueId: linked.id,
      issueNumber: linked.number,
      issueTitle: linked.title,
      issueStatus: linked.status,
      boardKey: linkedBoard.key,
      originalStatus: original.status,
    })
    .from(ideas)
    .leftJoin(linked, and(eq(linked.id, ideas.issueId), eq(linked.workspaceId, ideas.workspaceId)))
    .leftJoin(
      linkedBoard,
      and(eq(linkedBoard.id, linked.projectId), eq(linkedBoard.workspaceId, ideas.workspaceId)),
    )
    .leftJoin(
      original,
      and(eq(original.id, linked.duplicateOfId), eq(original.workspaceId, ideas.workspaceId)),
    )
    .where(where)
    .orderBy(...ORDERS[order])
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    shipped: ideaShipped({ status: row.issueStatus, duplicateOfStatus: row.originalStatus }),
  }));
}

export type IdeaRow = Awaited<ReturnType<typeof ideaRows>>[number];
