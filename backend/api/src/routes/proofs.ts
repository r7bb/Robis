import { type Database, publishedProofs, recordAudit, users, workspaces } from '@robis/database';
import { contracts, proofPathOf } from '@robis/shared';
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
import {
  offHere,
  type ProofRow,
  publishProof,
  setProofPages,
  takeDownPages,
} from '../proofs/publish.ts';
import type { ProofKeys } from '../proofs/signing.ts';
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
const mineOf = (row: ProofRow) => ({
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

/** Whether the workspace lets members publish pages. */
async function allowedIn(db: Database, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: workspaces.proofPagesEnabled })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.on ?? false;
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
      const row = await publishProof(db, {
        workspaceId,
        actor: { ...auditActor(request), id: currentUser(request).id },
        period: { from: body.from, to: body.to, timeZone: body.timeZone },
        listed: body.listed,
        signer,
        issuer,
        now: new Date(),
      });
      return { page: mineOf(row) };
    },
  );

  serve(app, contracts['proofs.unpublish'], { preHandler: owner }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const userId = currentUser(request).id;
    await db.transaction(async (tx) => {
      const gone = await takeDownPages(tx, workspaceId, new Date(), userId);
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
      await db.transaction((tx) => setProofPages(tx, auditActor(request), workspaceId, enabled));
      return { proofPagesEnabled: enabled };
    },
  );

  await proofPublicRoutes(app, { db, keys, issuer });
}
