import { createHash } from 'node:crypto';
import {
  type Database,
  memberNow,
  publishedProofs,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, contracts, isCanonicalJson, PROOF_SLUG, type ProofSummary } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { checkProofText, type ProofKeys, proofKeysDocument } from '../proofs/signing.ts';
import { fileOf } from '../proofs/summary.ts';

/**
 * Proof of work pages, for anyone: a page by its address, the keys that
 * check its file, and a check of a file. No account, every route rate
 * limited per network before it reads anything.
 */

/** Reads of pages per network a minute, before any lookup. */
const READS_PER_NETWORK_PER_MINUTE = 120;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
/** Checks of a file per network a minute: each is one signature check. */
const CHECKS_PER_MINUTE = 30;
/** Reads of the key list per network a minute. */
const KEY_READS_PER_MINUTE = 120;
/** The most a file sent to be checked may weigh. */
const CHECK_BODY_MAX_BYTES = 32 * 1024;

/** A page's answer: never cached by others, never passed on as a referrer, the JSON never indexed. */
const PUBLIC_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (slug: string) =>
  `proof|${createHash('sha256').update(slug).digest('base64url').slice(0, 22)}`;

const byNetwork = (name: string, limit: number) =>
  rateLimit({
    name,
    limit,
    windowMs: 60_000,
    key: (request) => `network:${networkOf(request.ip)}`,
  });

/** A page and whether its owner may still show it: not deleted, still a member who may. */
async function pageOf(db: Database, slug: string) {
  const [row] = await db
    .select({
      page: publishedProofs,
      deletedAt: users.deletedAt,
      role: workspaceMembers.role,
      allowed: workspaces.proofPagesEnabled,
    })
    .from(publishedProofs)
    .innerJoin(users, eq(users.id, publishedProofs.userId))
    .innerJoin(workspaces, eq(workspaces.id, publishedProofs.workspaceId))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, publishedProofs.workspaceId),
        eq(workspaceMembers.userId, publishedProofs.userId),
        memberNow(),
      ),
    )
    .where(eq(publishedProofs.slug, slug));
  return row ?? null;
}

export async function proofPublicRoutes(
  app: FastifyInstance,
  { db, keys, issuer }: { db: Database; keys: ProofKeys; issuer: string },
) {
  // Counted once the lookup is done: a live page in its own bucket, under
  // a hash so the store never holds an address; every miss in one shared
  // bucket, so guessing can neither add rows to the store nor slow a page.
  const readLimit = rateLimit({
    name: 'proof-read',
    limit: READS_PER_PAGE_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { pageBucket?: string }).pageBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { pageBucket?: string }).pageBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };

  /*
   * The page, for the web app's server to render: the summary exactly as it
   * was signed and stored, never worked out again. An address that never
   * was a page is not found; one taken down is gone, and so is one whose
   * owner was deleted, left, may no longer publish or whose workspace
   * turned pages off, whatever the row says.
   */
  serve(
    app,
    contracts['proofs.public'],
    { preHandler: byNetwork('proof-read-network', READS_PER_NETWORK_PER_MINUTE) },
    async (request, { params: { slug } }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      if (!PROOF_SLUG.test(slug)) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
      const found = await pageOf(db, slug);
      if (!found) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
      await countRead(request, reply, pageBucket(slug));
      const { page } = found;
      const shown =
        !page.unpublishedAt &&
        page.summary !== null &&
        page.signature !== null &&
        found.deletedAt === null &&
        found.allowed &&
        found.role !== null &&
        can(found.role, 'contribution:read_own');
      if (!shown || page.summary === null || page.signature === null) {
        throw new ApiError(410, 'proof_unpublished', 'This page was taken down');
      }
      return {
        summary: JSON.parse(page.summary) as ProofSummary,
        file: fileOf(page, page.summary, page.signature, issuer),
        listed: page.listed,
      };
    },
  );

  const document = proofKeysDocument(keys, issuer);
  serve(
    app,
    contracts['proofs.keys'],
    { preHandler: byNetwork('proof-keys', KEY_READS_PER_MINUTE) },
    async (_request, _input, reply) => {
      reply.header('cache-control', 'public, max-age=300');
      return document;
    },
  );

  serve(
    app,
    contracts['proofs.check'],
    {
      preHandler: byNetwork('proof-check', CHECKS_PER_MINUTE),
      bodyLimit: CHECK_BODY_MAX_BYTES,
    },
    async (_request, { body }, reply) => {
      reply.header('cache-control', 'no-store');
      return checkFile(keys, body.file);
    },
  );
}

/**
 * Whether a file holds a summary one of the keys signed: the file's shape,
 * then its summary in canonical form and as a summary, then the signature
 * over those exact bytes, by a key that was in use on the date it names.
 */
function checkFile(keys: ProofKeys, raw: unknown) {
  const file = contracts['proofs.public'].response.shape.file.safeParse(raw);
  if (!file.success) return { ok: false as const, reason: 'not_file' as const };
  const { summary: text, signature } = file.data;
  if (!isCanonicalJson(text)) return { ok: false as const, reason: 'not_canonical' as const };
  const summary = contracts['proofs.public'].response.shape.summary.safeParse(JSON.parse(text));
  if (!summary.success) return { ok: false as const, reason: 'not_summary' as const };
  const checked = checkProofText(
    keys,
    text,
    signature.keyId,
    signature.value,
    summary.data.publishedAt,
  );
  if (!checked.ok) return checked;
  return { ok: true as const, keyId: checked.keyId, summary: summary.data };
}
