import { generateSessionToken } from '@robis/auth';
import {
  type Database,
  decodeCursor,
  encodeCursor,
  ideaPages,
  ideas,
  issues,
  projects,
  recordAudit,
  type Tx,
  users,
  workspaces,
} from '@robis/database';
import {
  can,
  contracts,
  IDEAS_LISTED,
  type IdeaState,
  ideasPagePath,
  issueKeyParts,
  isUuid,
  publicTextProblem,
} from '@robis/shared';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { type IdeaRow, ideaRows } from '../ideas/rows.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { loadProject } from './projects.ts';

/**
 * A board's public feedback page, the team's side: its admins turn it on
 * and share its link, take a new one or turn it off; its members read the
 * ideas sent (newest first, so a new one always reaches them), show them on
 * the page or hide them, and link them to issues. The page as people
 * without an account use it is ideas-public.ts.
 *
 * Nothing posted is shown until a member shows it. What the page shows is
 * plain text, without web or mail addresses. An email someone leaves stays
 * with the idea, for the workspace's admins, never in the issue, a log or
 * the audit trail.
 */

const HOUR_MS = 60 * 60_000;
/** Changes to a page, per admin: far more than setting one up takes. */
const CHANGES_PER_HOUR = 30;
/** Ideas shown, hidden, linked or deleted, per member: a long review sitting. */
const REVIEWS_PER_HOUR = 300;

const shownPage = (row: typeof ideaPages.$inferSelect) => ({
  enabled: row.enabled,
  path: ideasPagePath(row.token),
  createdAt: row.createdAt,
});

/** An idea as the team sees it; the address only for those who may see members' addresses. */
function memberIdea(row: IdeaRow, seesEmail: boolean) {
  return {
    id: row.id,
    title: row.title,
    details: row.details,
    email: seesEmail ? row.email : null,
    hasEmail: row.email !== null,
    state: row.state,
    votes: row.votes,
    votesLastDay: row.votesLastDay,
    issue:
      row.issueId && row.issueNumber !== null && row.issueTitle !== null && row.issueStatus
        ? {
            id: row.issueId,
            key: `${row.boardKey ?? '?'}-${row.issueNumber}`,
            title: row.issueTitle,
            status: row.issueStatus,
          }
        : null,
    shipped: row.shipped,
    createdAt: row.createdAt,
  };
}

/** Why the words cannot go on the public page, or null when they can. */
function publicProblem(idea: { title: string; details: string }): string | null {
  return publicTextProblem(idea.title, 1000) ?? publicTextProblem(idea.details, 10_000);
}

/** The issue with this key in the workspace, or a plain refusal. */
async function issueByKey(tx: Tx, workspaceId: string, text: string) {
  const parts = issueKeyParts(text);
  if (!parts) throw ApiError.badRequest('That isn’t an issue key, such as WEB-12', 'bad_issue_key');
  const [row] = await tx
    .select({ id: issues.id })
    .from(issues)
    .innerJoin(
      projects,
      and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)),
    )
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.workspaceId, workspaceId),
        eq(sql`upper(${projects.key})`, parts.key),
        eq(issues.number, parts.number),
      ),
    );
  if (!row) throw ApiError.badRequest('No issue in this workspace has that key', 'issue_not_found');
  return row.id;
}

/**
 * An idea's words and state after a change, refused when it would show on
 * the public page with a web or mail address in it.
 */
function nextIdea(
  held: { title: string; details: string; state: IdeaState },
  body: { title?: string; details?: string; state?: 'public' | 'hidden' },
) {
  const next = {
    title: body.title ?? held.title,
    details: body.details ?? held.details,
    state: body.state ?? held.state,
  };
  const problem = next.state === 'public' ? publicProblem(next) : null;
  if (problem) throw ApiError.badRequest(problem, 'not_public');
  return next;
}

/** The issue an idea is linked to after a change: kept, cleared (null) or found by its key. */
async function linkedIssueId(
  tx: Tx,
  workspaceId: string,
  before: string | null,
  issueKey: string | null | undefined,
): Promise<string | null> {
  if (issueKey === undefined) return before;
  if (issueKey === null) return null;
  return issueByKey(tx, workspaceId, issueKey);
}

/** What a change to an idea records: shown or hidden first, else linked, else its words. */
function ideaEvent(
  reviewed: boolean,
  state: string,
  issueKey: string | null | undefined,
): { eventType: string } {
  if (reviewed && state === 'public') return { eventType: 'idea.shown' };
  if (reviewed) return { eventType: 'idea.hidden' };
  if (issueKey !== undefined) return { eventType: 'idea.linked' };
  return { eventType: 'idea.edited' };
}

export async function ideaRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'idea-page-change',
    limit: CHANGES_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const reviewLimit = rateLimit({
    name: 'idea-review',
    limit: REVIEWS_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const admin = [requireAuth, requireMembership(db, 'workspace:update')];
  const adminChange = [...admin, changeLimit];

  /** A person sets up a public page, not an agent or a script's token. */
  function assertPerson(request: FastifyRequest) {
    if (currentUser(request).kind !== 'human') {
      throw ApiError.forbidden('A person sets up the feedback page');
    }
  }

  /** Speaking for the workspace in public needs a confirmed address, as publishing does. */
  async function assertConfirmed(request: FastifyRequest) {
    const [row] = await db
      .select({ verifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, currentUser(request).id));
    if (!row?.verifiedAt) {
      throw ApiError.forbidden('Confirm your email address before turning the page on');
    }
  }

  /** Record a change to a board's page or its ideas: what happened, never an address or words. */
  function audit(
    tx: Tx,
    request: FastifyRequest,
    project: { id: string; name: string },
    change: { eventType: string },
  ) {
    return recordAudit(tx, auditActor(request), {
      workspaceId: currentMembership(request).workspaceId,
      entityType: 'project',
      entityId: project.id,
      eventType: change.eventType,
      payload: { name: project.name },
    });
  }

  /** The page's row after a change to it, or not found when there is none yet. */
  async function changePage(
    request: FastifyRequest,
    projectId: string,
    set: Partial<typeof ideaPages.$inferInsert>,
    change: { eventType: string },
  ) {
    const project = await loadProject(
      db,
      currentMembership(request).workspaceId,
      projectId,
      currentUser(request).id,
    );
    return db.transaction(async (tx) => {
      const [saved] = await tx
        .update(ideaPages)
        .set(set)
        .where(
          and(
            eq(ideaPages.projectId, project.id),
            eq(ideaPages.workspaceId, currentMembership(request).workspaceId),
          ),
        )
        .returning();
      if (!saved) throw ApiError.notFound('This board has no feedback page');
      await audit(tx, request, project, change);
      return { page: shownPage(saved) };
    });
  }

  serve(
    app,
    contracts['ideas.page'],
    { preHandler: admin },
    async (request, { params: { projectId } }) => {
      // The link is a secret: shown to people, never to an agent's token.
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const [row] = await db
        .select()
        .from(ideaPages)
        .where(and(eq(ideaPages.projectId, project.id), eq(ideaPages.workspaceId, workspaceId)));
      const [workspace] = await db
        .select({ changelogToken: workspaces.changelogToken })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      return {
        page: row ? shownPage(row) : null,
        widgetPath: workspace?.changelogToken
          ? `/changelog/${workspace.changelogToken}/widget`
          : null,
      };
    },
  );

  serve(
    app,
    contracts['ideas.enable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      await assertConfirmed(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return db.transaction(async (tx) => {
        const [saved] = await tx
          .insert(ideaPages)
          .values({
            workspaceId,
            projectId: project.id,
            token: generateSessionToken(),
            voteSalt: generateSessionToken(),
            enabled: true,
            createdBy: currentUser(request).id,
          })
          // On again: the address it had works again, and ideas are filed
          // as the admin who turned it on this time.
          .onConflictDoUpdate({
            target: ideaPages.projectId,
            set: { enabled: true, createdBy: currentUser(request).id },
          })
          .returning();
        await audit(tx, request, project, { eventType: 'idea_page.enabled' });
        return { page: shownPage(saved!) };
      });
    },
  );

  serve(
    app,
    contracts['ideas.disable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      return changePage(
        request,
        projectId,
        { enabled: false },
        { eventType: 'idea_page.disabled' },
      );
    },
  );

  serve(
    app,
    contracts['ideas.rotate'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      await assertConfirmed(request);
      return changePage(
        request,
        projectId,
        { token: generateSessionToken() },
        { eventType: 'idea_page.rotated' },
      );
    },
  );

  serve(
    app,
    contracts['ideas.ideas'],
    // Members and their agents, as the triage inbox: a guest does not read it.
    { preHandler: [requireAuth, requireMembership(db, 'issue:create')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId, role } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const filters: SQL[] = [eq(ideas.projectId, project.id), eq(ideas.workspaceId, workspaceId)];
      // Keyset paging, as the issue list does: strictly after the cursor's
      // idea in (created_at, id), read back from that idea in this board, so
      // a cursor from elsewhere finds nothing. A malformed one is the first page.
      const cursorId = decodeCursor(query.cursor);
      if (cursorId) {
        filters.push(
          sql`(${ideas.createdAt}, ${ideas.id}) < (
            select cursor_idea.created_at, cursor_idea.id from ${ideas} as cursor_idea
            where cursor_idea.id = ${cursorId}::uuid
              and cursor_idea.workspace_id = ${workspaceId}::uuid
              and cursor_idea.project_id = ${project.id}::uuid
          )`,
        );
      }
      const rows = await ideaRows(db, and(...filters)!, IDEAS_LISTED, 'newest');
      const seesEmail = can(role, 'workspace:update') && currentUser(request).kind === 'human';
      const last = rows.at(-1);
      return {
        ideas: rows.map((row) => memberIdea(row, seesEmail)),
        nextCursor: rows.length === IDEAS_LISTED && last ? encodeCursor(last.id) : null,
      };
    },
  );

  serve(
    app,
    contracts['ideas.updateIdea'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), reviewLimit] },
    async (request, { params: { projectId, ideaId }, body }) => {
      const { workspaceId, role } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      if (!isUuid(ideaId)) throw ApiError.notFound('Idea not found');
      const mine = and(
        eq(ideas.id, ideaId),
        eq(ideas.projectId, project.id),
        eq(ideas.workspaceId, workspaceId),
      )!;
      const row = await db.transaction(async (tx) => {
        const [held] = await tx.select().from(ideas).where(mine).for('update');
        if (!held) throw ApiError.notFound('Idea not found');
        const next = nextIdea(held, body);
        const issueId = await linkedIssueId(tx, workspaceId, held.issueId, body.issueKey);
        const reviewed = next.state !== held.state;
        await tx
          .update(ideas)
          .set({
            ...next,
            issueId,
            ...(reviewed ? { reviewedBy: currentUser(request).id, reviewedAt: new Date() } : {}),
          })
          .where(mine);
        await audit(tx, request, project, ideaEvent(reviewed, next.state, body.issueKey));
        const [after] = await ideaRows(tx, mine, 1);
        return after!;
      });
      const seesEmail = can(role, 'workspace:update') && currentUser(request).kind === 'human';
      return { idea: memberIdea(row, seesEmail) };
    },
  );

  serve(
    app,
    contracts['ideas.deleteIdea'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), reviewLimit] },
    async (request, { params: { projectId, ideaId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      if (!isUuid(ideaId)) throw ApiError.notFound('Idea not found');
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(ideas)
          .where(
            and(
              eq(ideas.id, ideaId),
              eq(ideas.projectId, project.id),
              eq(ideas.workspaceId, workspaceId),
            ),
          )
          .returning({ id: ideas.id });
        if (gone.length === 0) throw ApiError.notFound('Idea not found');
        await audit(tx, request, project, { eventType: 'idea.deleted' });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['ideas.forgetEmail'],
    { preHandler: [...admin, changeLimit] },
    async (request, { body }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const cleared = await db.transaction(async (tx) => {
        const rows = await tx
          .update(ideas)
          .set({ email: null })
          .where(
            and(
              eq(ideas.workspaceId, workspaceId),
              eq(sql`lower(${ideas.email})`, body.email.toLowerCase()),
            ),
          )
          .returning({ id: ideas.id });
        // That it happened and how many, never the address.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'idea.email_forgotten',
          payload: { cleared: rows.length },
        });
        return rows.length;
      });
      return { cleared };
    },
  );
}
