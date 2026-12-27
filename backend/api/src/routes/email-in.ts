import { randomBytes } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import {
  boardEmailInboxes,
  type Database,
  holdLock,
  recordAudit,
  type Tx,
  workspaces,
} from '@robis/database';
import {
  boardAddress,
  boardSlug,
  contracts,
  EMAIL_LOCAL_RANDOM_LENGTH,
  emailHookPath,
  normaliseDomain,
} from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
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
 * Email in, for workspace admins: the domain the workspace takes mail at,
 * entered once, and each board's address, turned on or off or made anew.
 * The signing secret is shown only when it is made. The hook that takes
 * the mail is in `email-hook.ts`.
 */

/** Changes to email in, per admin: far more than setting it up takes. */
const CHANGES_PER_HOUR = 30;
const HOUR_MS = 60 * 60_000;

/** Letters and digits no one misreads, 32 of them, so each byte maps without bias. */
const RANDOM_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A board's part of an address: its name, a hyphen and a random part. */
function newLocalPart(project: { name: string; key: string }): string {
  const random = [...randomBytes(EMAIL_LOCAL_RANDOM_LENGTH)]
    .map((byte) => RANDOM_ALPHABET[byte % RANDOM_ALPHABET.length])
    .join('');
  return `${boardSlug(project.name, project.key)}-${random}`;
}

type InboxRow = typeof boardEmailInboxes.$inferSelect;

const shown = (row: InboxRow, domain: string | null) => ({
  enabled: row.enabled,
  localPart: row.localPart,
  address: boardAddress(row.localPart, domain),
  hookPath: emailHookPath(row.token),
  createdAt: row.createdAt,
});

export async function emailInRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'email-in-change',
    limit: CHANGES_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const admin = [requireAuth, requireMembership(db, 'workspace:update')];
  const adminChange = [...admin, changeLimit];

  /** A person sets up mail from outside, not an agent or a script's token: the secret is shown to them. */
  function assertPerson(request: FastifyRequest) {
    if (currentUser(request).kind !== 'human') {
      throw ApiError.forbidden('A person sets up email in');
    }
  }

  async function domainOf(workspaceId: string): Promise<string | null> {
    const [row] = await db
      .select({ domain: workspaces.emailInDomain })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    return row?.domain ?? null;
  }

  async function inboxOf(projectId: string): Promise<InboxRow | null> {
    const [row] = await db
      .select()
      .from(boardEmailInboxes)
      .where(eq(boardEmailInboxes.projectId, projectId));
    return row ?? null;
  }

  /** Record a change: what happened, never the address, hook or secret. */
  function audit(
    tx: Tx,
    request: FastifyRequest,
    project: { id: string; name: string },
    eventType: string,
  ) {
    return recordAudit(tx, auditActor(request), {
      workspaceId: currentMembership(request).workspaceId,
      entityType: 'project',
      entityId: project.id,
      eventType,
      payload: { name: project.name },
    });
  }

  serve(
    app,
    contracts['emailIn.get'],
    { preHandler: admin },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const [row, domain] = await Promise.all([inboxOf(project.id), domainOf(workspaceId)]);
      return { inbox: row ? shown(row, domain) : null, domain };
    },
  );

  serve(
    app,
    contracts['emailIn.enable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const made = await db.transaction(async (tx) => {
        await holdLock(tx, `email-in:${project.id}`);
        const [had] = await tx
          .select({ id: boardEmailInboxes.id })
          .from(boardEmailInboxes)
          .where(eq(boardEmailInboxes.projectId, project.id));
        // On again: the address and secret it had work again, and mail is
        // filed as the admin who turned it on this time.
        const [row] = had
          ? await tx
              .update(boardEmailInboxes)
              .set({ enabled: true, createdBy: currentUser(request).id })
              .where(eq(boardEmailInboxes.id, had.id))
              .returning()
          : await tx
              .insert(boardEmailInboxes)
              .values({
                workspaceId,
                projectId: project.id,
                token: generateSessionToken(),
                localPart: newLocalPart(project),
                secret: generateSessionToken(),
                enabled: true,
                createdBy: currentUser(request).id,
              })
              .returning();
        await audit(tx, request, project, 'email_in.enabled');
        return { row: row!, secret: had ? null : row!.secret };
      });
      const domain = await domainOf(workspaceId);
      return { inbox: shown(made.row, domain), domain, secret: made.secret };
    },
  );

  serve(
    app,
    contracts['emailIn.disable'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(boardEmailInboxes)
          .set({ enabled: false })
          .where(eq(boardEmailInboxes.projectId, project.id))
          .returning();
        if (!saved) throw ApiError.notFound('This board has no email address');
        await audit(tx, request, project, 'email_in.disabled');
        return saved;
      });
      const domain = await domainOf(workspaceId);
      return { inbox: shown(row, domain), domain };
    },
  );

  serve(
    app,
    contracts['emailIn.rotate'],
    { preHandler: adminChange },
    async (request, { params: { projectId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const row = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(boardEmailInboxes)
          .set({
            token: generateSessionToken(),
            localPart: newLocalPart(project),
            secret: generateSessionToken(),
          })
          .where(eq(boardEmailInboxes.projectId, project.id))
          .returning();
        if (!saved) throw ApiError.notFound('This board has no email address');
        await audit(tx, request, project, 'email_in.rotated');
        return saved;
      });
      const domain = await domainOf(workspaceId);
      return { inbox: shown(row, domain), domain, secret: row.secret };
    },
  );

  serve(
    app,
    contracts['emailIn.setDomain'],
    { preHandler: adminChange },
    async (request, { body }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const domain = body.domain === null ? null : normaliseDomain(body.domain);
      if (body.domain !== null && domain === null) {
        throw ApiError.badRequest('Enter a domain name, such as example.com', 'bad_domain');
      }
      await db.transaction(async (tx) => {
        await tx
          .update(workspaces)
          .set({ emailInDomain: domain })
          .where(eq(workspaces.id, workspaceId));
        // The domain is the workspace's own, not a person's: kept in the trail.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.email_domain_set',
          payload: { domain },
        });
      });
      return { domain };
    },
  );
}
