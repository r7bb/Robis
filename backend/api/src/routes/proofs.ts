import { randomBytes } from 'node:crypto';
import {
  type Database,
  holdProofs,
  publishedProofs,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, contracts, proofPathOf, proofSignedText } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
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
import { type ProofKeys, signProofText } from '../proofs/signing.ts';
import { summaryOf } from '../proofs/summary.ts';
import { proofPublicRoutes } from './proofs-public.ts';

/**
 * Proof of work pages: a person publishes a signed summary of their own
 * contribution record for one workspace, as a page anyone with its address
 * can read. Opt in, one live page per person per workspace, counts and
 * kinds only, and only where the workspace allows it. The summary is
 * signed and stored when it is published and served as stored, so a page
 * never shows later work; taking it down keeps a tombstone, so the address
 * answers 410. The routes for anyone are in `proofs-public.ts`.
 */

/** Pages one person may publish in an hour: far more than anyone needs. */
const PUBLISHES_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
/** Bytes of randomness in a page's address. */
const SLUG_BYTES = 16;

type Row = typeof publishedProofs.$inferSelect;

const mineOf = (row: Row) => ({
  slug: row.slug,
  path: proofPathOf(row.slug),
  from: row.periodFrom,
  to: row.periodTo,
  listed: row.listed,
  publishedAt: row.publishedAt,
});

/** A person, not an agent, with a confirmed address: speaking in public is for them. */
async function assertMayPublish(db: Database, request: FastifyRequest) {
  const user = currentUser(request);
  if (user.kind !== 'human') throw ApiError.forbidden('A person publishes, not an agent');
  const [row] = await db
    .select({ verifiedAt: users.emailVerifiedAt })
    .from(users)
    .where(eq(users.id, user.id));
  if (!row?.verifiedAt) {
    throw ApiError.forbidden('Confirm your email address before publishing anything');
  }
}

const offHere = () =>
  new ApiError(
    403,
    'proof_off_here',
    'This workspace’s admins have turned proof of work pages off.',
  );

/** Whether the workspace lets members publish pages. */
async function allowedIn(db: Database, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: workspaces.proofPagesEnabled })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.on ?? false;
}

/**
 * Inside the publish: the workspace still allows pages and the person is
 * still a member who may publish, each row held FOR SHARE, so a deletion,
 * a removal or the setting turned off that is under way finishes first and
 * is then seen, and one that starts later waits for the page to be saved
 * and then takes it down.
 */
async function assertStillMay(tx: Tx, workspaceId: string, userId: string) {
  const [workspace] = await tx
    .select({ on: workspaces.proofPagesEnabled })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('share');
  if (!workspace) throw ApiError.notFound('Workspace not found');
  if (!workspace.on) throw offHere();
  const [member] = await tx
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .for('share');
  if (!member || !can(member.role, 'contribution:read_own')) {
    throw ApiError.notFound('Workspace not found');
  }
}

/** Every live page in the workspace, or one person's, taken down: tombstones, answering 410. */
function takeDown(tx: Tx, workspaceId: string, now: Date, userId?: string) {
  return tx
    .update(publishedProofs)
    .set({ summary: null, signature: null, unpublishedAt: now })
    .where(
      and(
        eq(publishedProofs.workspaceId, workspaceId),
        userId ? eq(publishedProofs.userId, userId) : undefined,
        isNull(publishedProofs.unpublishedAt),
      ),
    )
    .returning({ id: publishedProofs.id });
}

export async function proofRoutes(
  app: FastifyInstance,
  { db, keys, issuer }: { db: Database; keys: ProofKeys; issuer: string },
) {
  const owner = [requireAuth, requireMembership(db, 'contribution:read_own')];
  const publishLimit = rateLimit({
    name: 'proof-publish',
    limit: PUBLISHES_PER_HOUR,
    windowMs: HOUR_MS,
  });

  serve(app, contracts['proofs.mine'], { preHandler: owner }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const userId = currentUser(request).id;
    const [row] = await db
      .select()
      .from(publishedProofs)
      .where(
        and(
          eq(publishedProofs.workspaceId, workspaceId),
          eq(publishedProofs.userId, userId),
          isNull(publishedProofs.unpublishedAt),
        ),
      );
    return {
      page: row ? mineOf(row) : null,
      signing: keys.signer !== null,
      allowed: await allowedIn(db, workspaceId),
    };
  });

  serve(
    app,
    contracts['proofs.publish'],
    { preHandler: [...owner, publishLimit] },
    async (request, { body }) => {
      await assertMayPublish(db, request);
      const signer = keys.signer;
      if (!signer) {
        throw new ApiError(
          503,
          'proof_signing_off',
          'Publishing a page is not set up on this server yet.',
        );
      }
      const { workspaceId } = currentMembership(request);
      if (!(await allowedIn(db, workspaceId))) throw offHere();
      const userId = currentUser(request).id;
      const now = new Date();
      const slug = randomBytes(SLUG_BYTES).toString('base64url');
      const summary = await summaryOf(db, {
        workspaceId,
        userId,
        period: body,
        slug,
        issuer,
        now,
      });
      const text = proofSignedText(summary);
      const signature = signProofText(signer.key, text);

      const row = await db.transaction(async (tx) => {
        // One publish at a time per person per workspace: the page before
        // goes, and the new one takes its place.
        await holdProofs(tx, workspaceId, userId);
        await assertStillMay(tx, workspaceId, userId);
        const replaced = await takeDown(tx, workspaceId, now, userId);
        const [saved] = await tx
          .insert(publishedProofs)
          .values({
            workspaceId,
            userId,
            slug,
            periodFrom: summary.period.from,
            periodTo: summary.period.to,
            summary: text,
            signature,
            keyId: signer.keyId,
            listed: body.listed,
            publishedAt: now,
          })
          .returning();
        // The period and the choices, never the address: the address is the secret.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: userId,
          eventType: 'proof.published',
          payload: {
            from: summary.period.from,
            to: summary.period.to,
            listed: body.listed,
            replaced: replaced.length > 0,
          },
        });
        return saved!;
      });
      return { page: mineOf(row) };
    },
  );

  serve(app, contracts['proofs.unpublish'], { preHandler: owner }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const userId = currentUser(request).id;
    await db.transaction(async (tx) => {
      const gone = await takeDown(tx, workspaceId, new Date(), userId);
      if (gone.length === 0) throw ApiError.notFound('You have no page up in this workspace');
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'member',
        entityId: userId,
        eventType: 'proof.unpublished',
      });
    });
    return undefined;
  });

  /*
   * The admins' switch: whether members may publish pages naming this
   * workspace. Off takes every page here down, as tombstones, in the same
   * change; a publish under way holds the workspace row and is seen.
   */
  serve(
    app,
    contracts['workspaces.setProofPagesEnabled'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update')] },
    async (request, { body: { enabled } }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({ proofPagesEnabled: enabled, updatedAt: new Date() })
          .where(eq(workspaces.id, workspaceId))
          .returning({ id: workspaces.id });
        if (!row) throw ApiError.notFound('Workspace not found');
        const gone = enabled ? [] : await takeDown(tx, workspaceId, new Date());
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.proof_pages_enabled',
          payload: { enabled, takenDown: gone.length },
        });
      });
      return { proofPagesEnabled: enabled };
    },
  );

  await proofPublicRoutes(app, { db, keys, issuer });
}
