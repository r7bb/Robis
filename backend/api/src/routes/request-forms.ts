import { createHash } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import {
  type AuditActor,
  type Database,
  holdLock,
  issues,
  memberNow,
  projects,
  publishEvent,
  recordAudit,
  requestForms,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  can,
  cleanPublicText,
  contracts,
  looksAutomated,
  PUBLIC_PAGE_TOKEN,
  publicTextProblem,
  REQUEST_FORM_DEFAULT_TITLE,
  REQUEST_FORM_INTRO_MAX,
  REQUEST_FORM_TITLE_MAX,
  ROLES,
  requestDescription,
  requestFormPath,
} from '@robis/shared';
import { and, asc, count, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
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

/**
 * A project's public request form: its admins turn it on and share its
 * link, and people without an account send requests through it into the
 * project's triage. The address holds 256 random bits; "New link" replaces
 * them, so the old link stops working at once. Every address that is not a
 * form that is on (unknown, malformed, turned off, its project's triage off
 * or the project archived) is the same not found.
 *
 * What someone sends becomes an issue waiting in triage, filed as the
 * person who turned the form on while they are still a member, else as the
 * workspace's longest-standing owner, and marked with the form it came
 * through. The email they may give is put in the issue's description to
 * reply to, and nowhere else: never in a log or the audit trail.
 */

/** Requests one network may send in ten minutes: a person sends one, perhaps two. */
const SENDS_PER_NETWORK = 5;
const SEND_WINDOW_MS = 10 * 60_000;
/** Requests one form takes in an hour, counted in the database, so a crowd of networks cannot flood it. */
const SENDS_PER_FORM_PER_HOUR = 50;
const HOUR_MS = 60 * 60_000;
/** Reads of one form a minute: plenty for people, little for a crawler. */
const READS_PER_FORM_PER_MINUTE = 600;
/** Changes to a form, per admin: far more than setting one up takes. */
const CHANGES_PER_HOUR = 30;
/** A title and 5000 characters of details, each up to four bytes, and room to spare. */
const SEND_BODY_LIMIT_BYTES = 32 * 1024;

/** What a public answer carries: never cached, never passed on, never indexed. */
export const PUBLIC_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

/** The same answer for every address that is not a form that is on. */
const closed = () => ApiError.notFound('No such form');

/** A live form's read bucket: a hash of its address, never the address. */
const formBucket = (token: string) =>
  `form|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

const shown = (row: typeof requestForms.$inferSelect) => ({
  enabled: row.enabled,
  title: row.title,
  intro: row.intro,
  path: requestFormPath(row.token),
  createdAt: row.createdAt,
});

/** The words as the page will show them, or why they cannot be. */
function formText(body: { title?: string | undefined; intro?: string | undefined }) {
  const title =
    body.title === undefined ? undefined : cleanPublicText(body.title).replace(/\n+/g, ' ');
  const intro = body.intro === undefined ? undefined : cleanPublicText(body.intro);
  if (title === '') throw ApiError.badRequest('Give the form a title', 'not_public');
  const problem =
    (title === undefined ? null : publicTextProblem(title, REQUEST_FORM_TITLE_MAX)) ??
    (intro === undefined ? null : publicTextProblem(intro, REQUEST_FORM_INTRO_MAX));
  if (problem) throw ApiError.badRequest(problem, 'not_public');
  return {
    ...(title === undefined ? {} : { title }),
    ...(intro === undefined ? {} : { intro }),
  };
}

/** A request's start time and hidden field, read before the body is checked. */
export function sentFields(
  request: FastifyRequest,
): { website?: string; startedAt: number } | null {
  const body = request.body as { website?: unknown; startedAt?: unknown } | undefined;
  if (typeof body?.startedAt !== 'number') return null;
  return {
    startedAt: body.startedAt,
    ...(typeof body.website === 'string' ? { website: body.website } : {}),
  };
}

/** The form behind an address, if it is on and its project takes requests. */
async function liveForm(db: Database, token: string) {
  if (!PUBLIC_PAGE_TOKEN.test(token)) return null;
  const [row] = await db
    .select({
      id: requestForms.id,
      workspaceId: requestForms.workspaceId,
      projectId: requestForms.projectId,
      createdBy: requestForms.createdBy,
      title: requestForms.title,
      intro: requestForms.intro,
      projectName: projects.name,
      workspaceName: workspaces.name,
    })
    .from(requestForms)
    .innerJoin(projects, eq(projects.id, requestForms.projectId))
    .innerJoin(workspaces, eq(workspaces.id, requestForms.workspaceId))
    .where(
      and(
        eq(requestForms.token, token),
        eq(requestForms.enabled, true),
        eq(projects.triageEnabled, true),
        eq(projects.archived, false),
      ),
    );
  return row ?? null;
}

/** Roles that may file an issue, so a request is never shown as a guest's. */
const FILING_ROLES = ROLES.filter((role) => can(role, 'issue:create'));

/**
 * Who a request is filed as: whoever turned the form on, while they are
 * still a member who may file issues, else the workspace's longest-standing
 * owner.
 */
export async function filerOf(tx: Tx, form: { workspaceId: string; createdBy: string | null }) {
  const asOwner = eq(workspaceMembers.role, 'OWNER');
  const creatorFirst = form.createdBy
    ? [desc(sql`${workspaceMembers.userId} = ${form.createdBy}`)]
    : [];
  const [row] = await tx
    .select({ id: users.id, kind: users.kind })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, form.workspaceId),
        memberNow(),
        form.createdBy
          ? or(
              and(
                eq(workspaceMembers.userId, form.createdBy),
                inArray(workspaceMembers.role, FILING_ROLES),
              ),
              asOwner,
            )
          : asOwner,
      ),
    )
    .orderBy(...creatorFirst, asc(workspaceMembers.createdAt))
    .limit(1);
  return row ?? null;
}

/** Nobody in the workspace sends a request: Robis files it for them. */
export const formActor = (request: FastifyRequest): AuditActor => ({
  id: null,
  kind: 'system',
  requestId: request.id,
});

export async function requestFormRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'request-form-change',
    limit: CHANGES_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const admin = [requireAuth, requireMembership(db, 'workspace:update')];
  const adminChange = [...admin, changeLimit];

  /** A person sets up a public form, not an agent or a script's token. */
  function assertPerson(request: FastifyRequest) {
    if (currentUser(request).kind !== 'human') {
      throw ApiError.forbidden('A person sets up the request form');
    }
  }

  /** Speaking for the workspace in public needs a confirmed address, as publishing does. */
  async function assertConfirmed(request: FastifyRequest) {
    const [row] = await db
      .select({ verifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, currentUser(request).id));
    if (!row?.verifiedAt) {
      throw ApiError.forbidden('Confirm your email address before turning the form on');
    }
  }

  async function formRow(projectId: string) {
    const [row] = await db.select().from(requestForms).where(eq(requestForms.projectId, projectId));
    return row ?? null;
  }

  /** Record a change to a project's form: what happened, never the address or its words. */
  function audit(
    tx: Tx,
    request: FastifyRequest,
    project: { id: string; name: string },
    change: { eventType: string; payload?: Record<string, unknown> },
  ) {
    return recordAudit(tx, auditActor(request), {
      workspaceId: currentMembership(request).workspaceId,
      entityType: 'project',
      entityId: project.id,
      eventType: change.eventType,
      payload: { name: project.name, ...change.payload },
    });
  }

  serve(
    app,
    contracts['requestForms.get'],
    { preHandler: admin },
    async (request, { params: { projectId } }) => {
      // The link is a secret: shown to people, never to an agent's token.
      assertPerson(request);
      const project = await loadProject(
        db,
        currentMembership(request).workspaceId,
        projectId,
        currentUser(request).id,
      );
      const row = await formRow(project.id);
      return { form: row ? shown(row) : null };
    },
  );

  serve(
    app,
    contracts['requestForms.enable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      await assertConfirmed(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .insert(requestForms)
          .values({
            workspaceId,
            projectId: project.id,
            token: generateSessionToken(),
            title: REQUEST_FORM_DEFAULT_TITLE,
            enabled: true,
            createdBy: currentUser(request).id,
          })
          // On again: the address it had works again, and requests are
          // filed as the admin who turned it on this time.
          .onConflictDoUpdate({
            target: requestForms.projectId,
            set: { enabled: true, createdBy: currentUser(request).id },
          })
          .returning();
        await audit(tx, request, project, { eventType: 'request_form.enabled' });
        return saved!;
      });
      return { form: shown(row) };
    },
  );

  serve(
    app,
    contracts['requestForms.update'],
    { preHandler: adminChange },
    async (request, { params: { projectId }, body }) => {
      assertPerson(request);
      const project = await loadProject(
        db,
        currentMembership(request).workspaceId,
        projectId,
        currentUser(request).id,
      );
      const text = formText(body);
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(requestForms)
          .set(text)
          .where(eq(requestForms.projectId, project.id))
          .returning();
        if (!saved) throw ApiError.notFound('Turn the request form on first');
        // Which words changed, never the words.
        await audit(tx, request, project, {
          eventType: 'request_form.updated',
          payload: { fields: Object.keys(text) },
        });
        return saved;
      });
      return { form: shown(row) };
    },
  );

  serve(
    app,
    contracts['requestForms.disable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      const project = await loadProject(
        db,
        currentMembership(request).workspaceId,
        projectId,
        currentUser(request).id,
      );
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(requestForms)
          .set({ enabled: false })
          .where(eq(requestForms.projectId, project.id))
          .returning();
        if (!saved) throw ApiError.notFound('This board has no request form');
        await audit(tx, request, project, { eventType: 'request_form.disabled' });
        return saved;
      });
      return { form: shown(row) };
    },
  );

  serve(
    app,
    contracts['requestForms.rotate'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      await assertConfirmed(request);
      const project = await loadProject(
        db,
        currentMembership(request).workspaceId,
        projectId,
        currentUser(request).id,
      );
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(requestForms)
          .set({ token: generateSessionToken() })
          .where(eq(requestForms.projectId, project.id))
          .returning();
        if (!saved) throw ApiError.notFound('This board has no request form');
        await audit(tx, request, project, { eventType: 'request_form.rotated' });
        return saved;
      });
      return { form: shown(row) };
    },
  );

  /*
   * The form's words, for the web app's server to render. Counted once the
   * lookup is done: a live form in its own bucket, under a hash so the store
   * never holds an address; every miss in one shared bucket, so guessing can
   * neither add rows to the store nor slow a real form. Per form, not per
   * caller, since every read arrives from the web app's server.
   */
  const readLimit = rateLimit({
    name: 'request-form-read',
    limit: READS_PER_FORM_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { formBucket?: string }).formBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { formBucket?: string }).formBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };

  serve(
    app,
    contracts['requestForms.public'],
    {},
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const form = await liveForm(db, token);
      if (!form) {
        await countRead(request, reply, 'miss');
        throw closed();
      }
      await countRead(request, reply, formBucket(token));
      return {
        title: form.title,
        intro: form.intro,
        projectName: form.projectName,
        workspaceName: form.workspaceName,
      };
    },
  );

  // A script's request (the hidden field filled, or sent too soon) is
  // answered at once, before the limits, so it spends none of the budget
  // people need, and it is told nothing.
  const dropScripts = async (request: FastifyRequest, reply: FastifyReply) => {
    const sent = sentFields(request);
    if (sent && looksAutomated(sent, Date.now())) {
      return reply.code(201).headers(PUBLIC_HEADERS).send({ ok: true });
    }
  };

  const perNetwork = rateLimit({
    name: 'request-form-send',
    limit: SENDS_PER_NETWORK,
    windowMs: SEND_WINDOW_MS,
    key: (request) => `network:${networkOf(request.ip)}`,
  });

  serve(
    app,
    contracts['requestForms.send'],
    { bodyLimit: SEND_BODY_LIMIT_BYTES, preHandler: [dropScripts, perNetwork] },
    async (request, { params: { token }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      if (looksAutomated(body, Date.now())) return { ok: true as const };
      const form = await liveForm(db, token);
      if (!form) throw closed();

      const filed = await db.transaction(async (tx) => {
        // One request at a time per form, so a burst cannot pass the cap together.
        await holdLock(tx, `request-form:${form.id}`);
        const [recent] = await tx
          .select({ n: count() })
          .from(issues)
          .where(
            and(
              eq(issues.requestFormId, form.id),
              gt(
                issues.createdAt,
                sql`${new Date(Date.now() - HOUR_MS).toISOString()}::timestamptz`,
              ),
            ),
          );
        if ((recent?.n ?? 0) >= SENDS_PER_FORM_PER_HOUR) {
          throw new ApiError(
            429,
            'rate_limited',
            'This form has had a lot of requests in the last hour. Try again later.',
          );
        }
        const filer = await filerOf(tx, form);
        if (!filer) throw closed();
        const issue = await fileIssue(tx, formActor(request), {
          user: filer,
          workspaceId: form.workspaceId,
          projectId: form.projectId,
          input: {
            title: body.title,
            description: requestDescription(body.details ?? '', body.email),
            status: 'TODO',
            priority: 'NONE',
            triage: true,
          },
          toTriage: true,
          onlyTriage: true,
          requestFormId: form.id,
        }).catch((error: unknown) => {
          // Triage turned off since the form was read: closed, like any other.
          if (error instanceof ApiError && error.statusCode === 403) throw closed();
          throw error;
        });
        return { issue, filer };
      });

      // The request is kept either way: a board that misses the event
      // catches up on its next refresh, so a failed publish is only logged.
      try {
        await publishEvent(db, {
          type: 'issue.created',
          workspaceId: form.workspaceId,
          projectId: form.projectId,
          issueId: filed.issue.id,
          actorId: filed.filer.id,
        });
      } catch (error) {
        request.log.warn({ err: error }, 'request form: board event not sent');
      }
      return { ok: true as const };
    },
  );
}
