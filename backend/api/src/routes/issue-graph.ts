import { boardVisibleTo, type Database, issues, projects } from '@robis/database';
import {
  capGraph,
  contracts,
  ISSUE_GRAPH_LINKS_MAX,
  ISSUE_GRAPH_NODES_MAX,
  type IssueStatus,
} from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { loadProject } from './projects.ts';

/**
 * A board's issues as a graph of who waits on whom (Blocked by), for the
 * board's Graph view: every link with an end on the board, both ends in the
 * workspace, and the issues at either end. Read by anyone who may read
 * issues. Capped (`capGraph`), so a board with thousands of links still
 * answers quickly, and says when it left some out.
 */
export async function issueGraphRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['projects.graph'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      // Another workspace's board is not found, as one that does not exist.
      const viewerId = currentUser(request).id;
      const project = await loadProject(db, workspaceId, projectId, viewerId);
      const rows = await db.execute<{ blocker_id: string; blocked_id: string }>(sql`
        select b.blocker_id, b.blocked_id
          from issue_blocks b
          join issues waiting on waiting.id = b.blocked_id and waiting.workspace_id = ${workspaceId}
          join issues blocker on blocker.id = b.blocker_id and blocker.workspace_id = ${workspaceId}
         where b.workspace_id = ${workspaceId}
           and (waiting.project_id = ${project.id} or blocker.project_id = ${project.id})
           -- A link to an issue on a private board they are not on is left out.
           and ${boardVisibleTo(viewerId, sql`waiting.project_id`)}
           and ${boardVisibleTo(viewerId, sql`blocker.project_id`)}
         order by b.created_at, b.blocker_id, b.blocked_id
         limit ${ISSUE_GRAPH_LINKS_MAX + 1}
      `);
      const all = [...rows].map((row) => ({
        blockerId: row.blocker_id,
        blockedId: row.blocked_id,
      }));
      const tooManyLinks = all.length > ISSUE_GRAPH_LINKS_MAX;
      const links = all.slice(0, ISSUE_GRAPH_LINKS_MAX);
      const ids = [...new Set(links.flatMap((link) => [link.blockerId, link.blockedId]))];
      if (ids.length === 0) return { issues: [], links: [], total: 0, capped: false };

      const found = await db
        .select({
          id: issues.id,
          key: sql<string>`${projects.key} || '-' || ${issues.number}`,
          title: issues.title,
          status: issues.status,
          projectId: issues.projectId,
        })
        .from(issues)
        .innerJoin(
          projects,
          and(eq(projects.id, issues.projectId), eq(projects.workspaceId, workspaceId)),
        )
        .where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, ids)))
        .orderBy(asc(projects.key), asc(issues.number));
      const nodes = found.map((issue) => ({
        id: issue.id,
        key: issue.key,
        title: issue.title,
        status: issue.status as IssueStatus,
        onBoard: issue.projectId === project.id,
      }));
      const graph = capGraph(nodes, links, ISSUE_GRAPH_NODES_MAX);
      return {
        issues: graph.nodes,
        links: graph.links,
        total: graph.total,
        capped: graph.capped || tooManyLinks,
      };
    },
  );
}
