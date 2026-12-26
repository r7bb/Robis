import { createHash } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import {
  type Database,
  holdLock,
  ideaPages,
  ideas,
  ideaVotes,
  issues,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
  users,
  workspaces,
} from '@robis/database';
import {
  can,
  contracts,
  IDEAS_LISTED,
  IDEAS_SHOWN,
  type IdeaState,
  ideaDescription,
  ideaShipped,
  ideasPagePath,
  issueKeyParts,
  isUuid,
  looksAutomated,
  PUBLIC_PAGE_TOKEN,
  publicIdeaOrder,
  publicTextProblem,
} from '@robis/shared';
import { and, count, desc, eq, gt, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { networkBucket, voterHash } from '../ideas/voter.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { fileIssue } from './issues.ts';
import { loadProject } from './projects.ts';
import { filerOf, formActor, PUBLIC_HEADERS, sentFields } from './request-forms.ts';

/**
 * A board's public feedback page. Its admins turn it on and share its link;
 * people without an account read the ideas the team chose to show, post
 * their own and vote. Built on the request form's footing: the same
 * unguessable address, the same not found for every address that is not a
 * page that is on, the same hidden field and timing for scripts, and a
 * new idea files an issue in the board's triage as a request does.
 *
 * Nothing posted is shown until a member shows it. What the page shows is
 * plain text, without web or mail addresses. An email someone leaves stays
 * with the idea, for the workspace's admins, never in the issue, a log or
 * the audit trail. A vote keeps only a salted hash of the browser's random
 * token; networks are counted for the limits under a hash, never kept.
 */

/** Ideas one network may post in ten minutes: a person posts one, perhaps two. */
const POSTS_PER_NETWORK = 5;
/** Votes one network may cast or take back in ten minutes: an office voting together, not a script. */
const VOTES_PER_NETWORK = 60;
const TEN_MINUTES_MS = 10 * 60_000;
/** Ideas one page takes in an hour, counted in the database, so a crowd of networks cannot flood it. */
const POSTS_PER_PAGE_PER_HOUR = 30;
const HOUR_MS = 60 * 60_000;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
/** Changes to a page, per admin: far more than setting one up takes. */
const CHANGES_PER_HOUR = 30;
/** Ideas shown, hidden, linked or deleted, per member: a long review sitting. */
const REVIEWS_PER_HOUR = 300;
/** A title, 2000 characters of details at up to four bytes each, and room to spare. */
const POST_BODY_LIMIT_BYTES = 16 * 1024;
/** A token and a yes or no. */
const VOTE_BODY_LIMIT_BYTES = 1024;

/** The same answer for every address that is not a page that is on. */
const closed = () => ApiError.notFound('No such page');

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (token: string) =>
  `ideas|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

const shownPage = (row: typeof ideaPages.$inferSelect) => ({
  enabled: row.enabled,
  path: ideasPagePath(row.token),
  createdAt: row.createdAt,
});

/** The page behind an address, if it is on and its board takes requests in triage. */
async function livePage(db: Database, token: string) {
  if (!PUBLIC_PAGE_TOKEN.test(token)) return null;
  const [row] = await db
    .select({
      id: ideaPages.id,
      workspaceId: ideaPages.workspaceId,
      projectId: ideaPages.projectId,
      createdBy: ideaPages.createdBy,
      voteSalt: ideaPages.voteSalt,
      projectName: projects.name,
      workspaceName: workspaces.name,
    })
    .from(ideaPages)
    .innerJoin(
      projects,
      and(eq(projects.id, ideaPages.projectId), eq(projects.workspaceId, ideaPages.workspaceId)),
    )
    .innerJoin(workspaces, eq(workspaces.id, ideaPages.workspaceId))
    .where(
      and(
        eq(ideaPages.token, token),
        eq(ideaPages.enabled, true),
        eq(projects.triageEnabled, true),
        eq(projects.archived, false),
      ),
    );
  return row ?? null;
}

/** The issue an idea is linked to, and the one that issue was marked a copy of: both in its workspace. */
const linked = alias(issues, 'linked_issue');
const original = alias(issues, 'original_issue');
const linkedBoard = alias(projects, 'linked_board');

const votesOf =
  sql<number>`(select count(*) from ${ideaVotes} where ${ideaVotes}.idea_id = ${ideas}.id)`.mapWith(
    Number,
  );

/** Ideas matching `where`, each with its votes and where its linked issue stands. */
async function ideaRows(db: Database | Tx, where: SQL, limit: number) {
  const rows = await db
    .select({
      id: ideas.id,
      title: ideas.title,
      details: ideas.details,
      email: ideas.email,
      state: ideas.state,
      createdAt: ideas.createdAt,
      votes: votesOf,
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
    .orderBy(desc(votesOf), desc(ideas.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    shipped: ideaShipped({ status: row.issueStatus, duplicateOfStatus: row.originalStatus }),
  }));
}

type IdeaRow = Awaited<ReturnType<typeof ideaRows>>[number];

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
    const project = await loadProject(db, currentMembership(request).workspaceId, projectId);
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
      const project = await loadProject(db, workspaceId, projectId);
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
      const project = await loadProject(db, workspaceId, projectId);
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
    async (request, { params: { projectId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId);
      const rows = await ideaRows(
        db,
        and(eq(ideas.projectId, project.id), eq(ideas.workspaceId, workspaceId))!,
        IDEAS_LISTED,
      );
      const seesEmail = can(role, 'workspace:update') && currentUser(request).kind === 'human';
      return {
        ideas: [...rows]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((row) => memberIdea(row, seesEmail)),
      };
    },
  );

  serve(
    app,
    contracts['ideas.updateIdea'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), reviewLimit] },
    async (request, { params: { projectId, ideaId }, body }) => {
      const { workspaceId, role } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId);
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
      const project = await loadProject(db, workspaceId, projectId);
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

  /*
   * The page itself, for the web app's server to render. Counted once the
   * lookup is done, as the request form is: a live page in its own bucket
   * under a hash of its address, every miss in one shared bucket.
   */
  const readLimit = rateLimit({
    name: 'idea-page-read',
    limit: READS_PER_PAGE_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { pageBucket?: string }).pageBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { pageBucket?: string }).pageBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };

  serve(app, contracts['ideas.public'], {}, async (request, { params: { token } }, reply) => {
    reply.headers(PUBLIC_HEADERS);
    const page = await livePage(db, token);
    if (!page) {
      await countRead(request, reply, 'miss');
      throw closed();
    }
    await countRead(request, reply, pageBucket(token));
    const rows = await ideaRows(
      db,
      and(
        eq(ideas.projectId, page.projectId),
        eq(ideas.workspaceId, page.workspaceId),
        eq(ideas.state, 'public'),
      )!,
      IDEAS_SHOWN,
    );
    return {
      projectName: page.projectName,
      workspaceName: page.workspaceName,
      ideas: publicIdeaOrder(
        rows.map((row) => ({
          id: row.id,
          title: row.title,
          details: row.details,
          votes: row.votes,
          shipped: row.shipped,
          createdAt: row.createdAt,
        })),
      ),
    };
  });

  // A script's idea (the hidden field filled, or sent too soon) is answered
  // at once, before the limits, so it spends none of the budget people need.
  const dropScripts = async (request: FastifyRequest, reply: FastifyReply) => {
    const sent = sentFields(request);
    if (sent && looksAutomated(sent, Date.now())) {
      return reply.code(201).headers(PUBLIC_HEADERS).send({ ok: true });
    }
  };

  /** Per network, under a hash: the limits never keep an address. */
  const byNetwork = (request: FastifyRequest) => `network:${networkBucket(networkOf(request.ip))}`;
  const postsPerNetwork = rateLimit({
    name: 'idea-post',
    limit: POSTS_PER_NETWORK,
    windowMs: TEN_MINUTES_MS,
    key: byNetwork,
  });
  const votesPerNetwork = rateLimit({
    name: 'idea-vote',
    limit: VOTES_PER_NETWORK,
    windowMs: TEN_MINUTES_MS,
    key: byNetwork,
  });

  serve(
    app,
    contracts['ideas.post'],
    { bodyLimit: POST_BODY_LIMIT_BYTES, preHandler: [dropScripts, postsPerNetwork] },
    async (request, { params: { token }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      if (looksAutomated(body, Date.now())) return { ok: true as const };
      const page = await livePage(db, token);
      if (!page) throw closed();

      const filed = await db.transaction(async (tx) => {
        // One idea at a time per page, so a burst cannot pass the cap together.
        await holdLock(tx, `idea-page:${page.id}`);
        const [recent] = await tx
          .select({ n: count() })
          .from(ideas)
          .where(
            and(
              eq(ideas.projectId, page.projectId),
              eq(ideas.workspaceId, page.workspaceId),
              gt(
                ideas.createdAt,
                sql`${new Date(Date.now() - HOUR_MS).toISOString()}::timestamptz`,
              ),
            ),
          );
        if ((recent?.n ?? 0) >= POSTS_PER_PAGE_PER_HOUR) {
          throw new ApiError(
            429,
            'rate_limited',
            'This page has had a lot of ideas in the last hour. Try again later.',
          );
        }
        const filer = await filerOf(tx, page);
        if (!filer) throw closed();
        const details = body.details ?? '';
        const issue = await fileIssue(tx, formActor(request), {
          user: filer,
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          input: {
            title: body.title,
            description: ideaDescription(details),
            status: 'TODO',
            priority: 'NONE',
            triage: true,
          },
          toTriage: true,
          onlyTriage: true,
        }).catch((error: unknown) => {
          // Triage turned off since the page was read: closed, like any other.
          if (error instanceof ApiError && error.statusCode === 403) throw closed();
          throw error;
        });
        await tx.insert(ideas).values({
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          title: body.title,
          details,
          email: body.email ?? null,
          issueId: issue.id,
        });
        return { issue, filer };
      });

      // The idea is kept either way: a board that misses the event catches
      // up on its next refresh, so a failed publish is only logged.
      try {
        await publishEvent(db, {
          type: 'issue.created',
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          issueId: filed.issue.id,
          actorId: filed.filer.id,
        });
      } catch (error) {
        request.log.warn({ err: error }, 'feedback page: board event not sent');
      }
      return { ok: true as const };
    },
  );

  serve(
    app,
    contracts['ideas.vote'],
    { bodyLimit: VOTE_BODY_LIMIT_BYTES, preHandler: [votesPerNetwork] },
    async (_request, { params: { token, ideaId }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const page = await livePage(db, token);
      if (!page) throw closed();
      if (!isUuid(ideaId)) throw ApiError.notFound('No such idea');
      return db.transaction(async (tx) => {
        // Only an idea the team shows on this page takes votes.
        const [idea] = await tx
          .select({ id: ideas.id })
          .from(ideas)
          .where(
            and(
              eq(ideas.id, ideaId),
              eq(ideas.projectId, page.projectId),
              eq(ideas.workspaceId, page.workspaceId),
              eq(ideas.state, 'public'),
            ),
          )
          .for('share');
        if (!idea) throw ApiError.notFound('No such idea');
        const voterHashed = voterHash(page.voteSalt, idea.id, body.voter);
        if (body.vote) {
          await tx
            .insert(ideaVotes)
            .values({ ideaId: idea.id, workspaceId: page.workspaceId, voterHash: voterHashed })
            .onConflictDoNothing();
        } else {
          await tx
            .delete(ideaVotes)
            .where(and(eq(ideaVotes.ideaId, idea.id), eq(ideaVotes.voterHash, voterHashed)));
        }
        const [tally] = await tx
          .select({ n: count() })
          .from(ideaVotes)
          .where(eq(ideaVotes.ideaId, idea.id));
        return { votes: tally?.n ?? 0, voted: body.vote };
      });
    },
  );
}
