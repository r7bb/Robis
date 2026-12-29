import { createHash } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import { type AuditActor, type Database, recordAudit, type Tx, workspaces } from '@robis/database';
import {
  contracts,
  isPublicRecordKind,
  PROOF_KEYS_PATH,
  PUBLIC_PAGE_TOKEN,
  type PublicRecordKind,
  publicRecordPath,
} from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { verifyDecision } from '../decisions/verify.ts';
import { ApiError } from '../errors.ts';
import { assertMayPublish } from '../may-publish.ts';
import { checkApprovedMinutes } from '../minutes/store.ts';
import { auditActor, currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateGate, rateLimit } from '../plugins/rate-limit.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { publicNotices, withdrawAllNotices } from '../public-record/notices.ts';
import {
  approvedMinutesIn,
  decisionShown,
  publicDecisions,
  publicMinutes,
  publicMotions,
} from '../public-record/read.ts';
import { PUBLIC_HEADERS } from './request-forms.ts';

/**
 * The public record (O6): an organization's adopted motions, approved
 * minutes and decided decisions on one page, for anyone with its address,
 * and a check of each item, with the notices of upcoming meetings their
 * organisers chose to publish (`routes/meeting-notice.ts`). Off until an owner turns it on
 * (`record:publish`, a person with a confirmed address); the address
 * holds 256 random bits, and turning it off clears it, so the page and
 * every check under it answer not found at once. Off also takes every
 * meeting notice down, so on again publishes none until an organiser
 * chooses to again. While it is on, the
 * owner may give it a new address instead, with the same effect on the
 * old one. What the page may show is in `public-record/read.ts`.
 *
 * Every route for anyone is limited per network before it reads anything;
 * a live page's reads are also counted in a bucket of their own, under a
 * hash of the address, and misses in a bucket per network, so one client
 * guessing addresses spends only its own budget.
 */

/** Turning it on or off, or a new address, per owner: far more than anyone needs. */
const SWITCHES_PER_HOUR = 20;
/** Reads of pages per network a minute, before any lookup. */
const READS_PER_NETWORK_PER_MINUTE = 120;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
/** Addresses that are no live page, per network a minute: a person mistypes a few. */
const MISSES_PER_NETWORK_PER_MINUTE = 30;
/** Checks per network a minute: each hashes a text again, or a signature. */
const CHECKS_PER_MINUTE = 30;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (token: string) =>
  `record|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

const networkKey = (request: FastifyRequest) => `network:${networkOf(request.ip)}`;

const byNetwork = (name: string, limit: number) =>
  rateLimit({ name, limit, windowMs: MINUTE_MS, key: networkKey });

/** A miss, counted against the network that asked and no other. */
const countMiss = rateGate({
  name: 'public-record-miss',
  limit: MISSES_PER_NETWORK_PER_MINUTE,
  windowMs: MINUTE_MS,
  key: networkKey,
});

/** The same answer for every address that is not a live page, and every item not on it. */
const notFound = () => ApiError.notFound('No such page');

/** The workspace whose record is at this address, while it is on. */
async function workspaceAt(db: Database, token: string) {
  if (!PUBLIC_PAGE_TOKEN.test(token)) return null;
  const [row] = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.publicRecordToken, token));
  return row ?? null;
}

async function tokenOf(db: Database, workspaceId: string): Promise<string | null> {
  const [row] = await db
    .select({ token: workspaces.publicRecordToken })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.token ?? null;
}

export async function publicRecordRoutes(
  app: FastifyInstance,
  { db, keys }: { db: Database; keys: ProofKeys },
) {
  const owners = [requireAuth, requireMembership(db, 'record:publish')];
  const switchLimit = rateLimit({
    name: 'public-record-switch',
    limit: SWITCHES_PER_HOUR,
    windowMs: HOUR_MS,
  });

  serve(app, contracts['publicRecord.get'], { preHandler: owners }, async (request) => {
    const token = await tokenOf(db, currentMembership(request).workspaceId);
    return { path: token ? publicRecordPath(token) : null };
  });

  // What the page lists, or would: the page's own reads, so the counts match it.
  serve(app, contracts['publicRecord.preview'], { preHandler: owners }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const [motions, minutes, decisions, notices] = await Promise.all([
      publicMotions(db, workspaceId),
      publicMinutes(db, workspaceId),
      publicDecisions(db, workspaceId),
      publicNotices(db, workspaceId),
    ]);
    return {
      motions: motions.length,
      minutes: minutes.length,
      decisions: decisions.length,
      notices: notices.length,
    };
  });

  serve(
    app,
    contracts['publicRecord.set'],
    { preHandler: [...owners, switchLimit] },
    async (request, { body: { enabled } }) => {
      const { workspaceId } = currentMembership(request);
      if (enabled) await assertMayPublish(db, request);
      const token = await db.transaction(async (tx) => {
        const [held] = await tx
          .select({ token: workspaces.publicRecordToken })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .for('update');
        if (!held) throw ApiError.notFound('Workspace not found');
        // Already as asked: the address people have keeps working, or stays gone.
        if (enabled === (held.token !== null)) return held.token;
        return enabled
          ? turnOnRecord(tx, auditActor(request), workspaceId)
          : turnOffRecord(tx, auditActor(request), workspaceId);
      });
      return { path: token ? publicRecordPath(token) : null };
    },
  );

  // A new address while it is on: the old one, and every check under it, not found at once.
  serve(
    app,
    contracts['publicRecord.renew'],
    { preHandler: [...owners, switchLimit] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      await assertMayPublish(db, request);
      const token = await db.transaction(async (tx) => {
        const [held] = await tx
          .select({ token: workspaces.publicRecordToken })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .for('update');
        if (!held) throw ApiError.notFound('Workspace not found');
        if (held.token === null) throw ApiError.conflict('The public record is off');
        const next = generateSessionToken();
        await tx
          .update(workspaces)
          .set({ publicRecordToken: next, updatedAt: new Date() })
          .where(eq(workspaces.id, workspaceId));
        // That it moved, never either address.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.public_record_rotated',
          payload: {},
        });
        return next;
      });
      return { path: publicRecordPath(token) };
    },
  );

  /** Count a read against its page's bucket. */
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) =>
    rateGate({
      name: 'public-record-read',
      limit: READS_PER_PAGE_PER_MINUTE,
      windowMs: MINUTE_MS,
      key: () => bucket,
    })(request, reply);

  /*
   * The page, for the web app's server to render: worked out from the
   * record as it stands on every read, never cached, so an item that
   * leaves the record (a decision moved to a private board, say) leaves
   * the page with it.
   */
  serve(
    app,
    contracts['publicRecord.public'],
    { preHandler: byNetwork('public-record-network', READS_PER_NETWORK_PER_MINUTE) },
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const workspace = await workspaceAt(db, token);
      if (!workspace) {
        await countMiss(request, reply);
        throw notFound();
      }
      await countRead(request, reply, pageBucket(token));
      const [notices, motions, minutes, decisions] = await Promise.all([
        publicNotices(db, workspace.id),
        publicMotions(db, workspace.id),
        publicMinutes(db, workspace.id),
        publicDecisions(db, workspace.id),
      ]);
      return {
        name: workspace.name,
        keysPath: PROOF_KEYS_PATH,
        notices,
        motions,
        minutes,
        decisions,
      };
    },
  );

  /*
   * Check one item again, as the members' pages do: minutes against their
   * standing version, the document and the signature; a decision against
   * the hash its `decision.decided` event holds. Not found for anything
   * not on the page.
   */
  serve(
    app,
    contracts['publicRecord.verify'],
    { preHandler: byNetwork('public-record-check', CHECKS_PER_MINUTE) },
    async (_request, { params: { token, kind, id } }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const workspace = await workspaceAt(db, token);
      if (!workspace || !isPublicRecordKind(kind)) throw notFound();
      const result = await checkOne(db, keys, workspace.id, kind, id);
      if (!result) throw notFound();
      return { kind, result };
    },
  );
}

/** On, with a new address, audited; the address. */
async function turnOnRecord(tx: Tx, actor: AuditActor, workspaceId: string): Promise<string> {
  const token = generateSessionToken();
  await tx
    .update(workspaces)
    .set({ publicRecordToken: token, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.public_record_on',
    payload: {},
  });
  return token;
}

/**
 * Off: the address gone and every meeting notice taken down with it, so
 * on again publishes none until an organiser chooses again. Audited once,
 * with how many notices came down.
 */
async function turnOffRecord(tx: Tx, actor: AuditActor, workspaceId: string): Promise<null> {
  await tx
    .update(workspaces)
    .set({ publicRecordToken: null, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const noticesWithdrawn = await withdrawAllNotices(tx, workspaceId);
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.public_record_off',
    payload: { noticesWithdrawn },
  });
  return null;
}

/** One item's check, or null for anything not on the page. */
async function checkOne(
  db: Database,
  keys: ProofKeys,
  workspaceId: string,
  kind: PublicRecordKind,
  id: string,
) {
  if (kind === 'minutes') {
    const row = await approvedMinutesIn(db, workspaceId, id);
    const check = row ? await checkApprovedMinutes(db, workspaceId, row, keys) : null;
    return check?.result ?? null;
  }
  if (!(await decisionShown(db, workspaceId, id))) return null;
  const verified = await verifyDecision(db, workspaceId, id);
  if (!verified || verified.state === 'proposed') return null;
  return verified.state;
}
