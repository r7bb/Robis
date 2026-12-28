import { createHash, randomBytes } from 'node:crypto';
import {
  type Database,
  findMembership,
  holdProofs,
  publishedProofs,
  recordAudit,
  users,
  workspaces,
} from '@robis/database';
import {
  canonicalZone,
  contracts,
  isCanonicalJson,
  PROOF_ALGORITHM,
  PROOF_FILE_FORMAT,
  PROOF_FORMAT,
  PROOF_KEYS_PATH,
  PROOF_SLUG,
  PROOF_VERSION,
  type ProofFile,
  type ProofSummary,
  periodBounds,
  proofCategoriesOf,
  proofPathOf,
  proofSignedText,
} from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import type { Asked } from '../contribution/items.ts';
import { contributionCategories } from '../contribution/record.ts';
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
import {
  checkProofText,
  type ProofKeys,
  proofKeysDocument,
  signProofText,
} from '../proofs/signing.ts';
import { inSnapshot, periodOf } from './contribution.ts';

/**
 * Proof of work pages: a person publishes a signed summary of their own
 * contribution record for one workspace, as a page anyone with its address
 * can read. Opt in, one live page per person per workspace, counts and
 * kinds only. The summary is signed and stored when it is published and
 * served as stored, so a page never shows later work; taking it down
 * keeps a tombstone, so the address answers 410.
 */

/** Pages one person may publish in an hour: far more than anyone needs. */
const PUBLISHES_PER_HOUR = 10;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
/** Checks of a file per network a minute: each is one signature check. */
const CHECKS_PER_MINUTE = 30;
/** Reads of the key list per network a minute. */
const KEY_READS_PER_MINUTE = 120;
/** The most a file sent to be checked may weigh. */
const CHECK_BODY_MAX_BYTES = 32 * 1024;
const HOUR_MS = 60 * 60 * 1000;
/** Bytes of randomness in a page's address. */
const SLUG_BYTES = 16;

/** A page's answer: never cached by others, never passed on as a referrer, the JSON never indexed. */
const PUBLIC_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (slug: string) =>
  `proof|${createHash('sha256').update(slug).digest('base64url').slice(0, 22)}`;

type Row = typeof publishedProofs.$inferSelect;

const mineOf = (row: Row) => ({
  slug: row.slug,
  path: proofPathOf(row.slug),
  from: row.periodFrom,
  to: row.periodTo,
  listed: row.listed,
  publishedAt: row.publishedAt,
});

/** The downloadable file for a stored page. */
function fileOf(row: Row, summary: string, signature: string, issuer: string): ProofFile {
  return {
    format: PROOF_FILE_FORMAT,
    version: PROOF_VERSION,
    summary,
    signature: { algorithm: PROOF_ALGORITHM, keyId: row.keyId, value: signature },
    keys: `${issuer}${PROOF_KEYS_PATH}`,
  };
}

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

/** Your own live page in a workspace, if any. */
async function livePage(db: Database, workspaceId: string, userId: string) {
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
  return row ?? null;
}

type PublishBody = { from: string; to: string; timeZone: string; listed: boolean };

/** The summary to sign, read from one snapshot of the record as it is now. */
async function summaryOf(
  db: Database,
  request: FastifyRequest,
  body: PublishBody,
  slug: string,
  issuer: string,
  now: Date,
): Promise<ProofSummary> {
  const { workspaceId } = currentMembership(request);
  const userId = currentUser(request).id;
  const timeZone = canonicalZone(body.timeZone);
  if (!timeZone) throw ApiError.badRequest('That is not a time zone', 'bad_time_zone');
  const { from, to } = periodOf(body, timeZone);
  const asked: Asked = {
    workspaceId,
    subjectId: userId,
    viewerId: userId,
    from,
    to,
    timeZone,
    ...periodBounds(from, to, timeZone),
  };
  return inSnapshot(db, async (tx) => {
    const [person] = await tx
      .select({ name: users.name, username: users.username })
      .from(users)
      .where(eq(users.id, userId));
    const [workspace] = await tx
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!person || !workspace) throw ApiError.notFound('Workspace not found');
    return {
      format: PROOF_FORMAT,
      version: PROOF_VERSION,
      issuer,
      slug,
      person: { name: person.name, username: person.username },
      workspace: { name: workspace.name },
      period: { from, to, timeZone },
      categories: proofCategoriesOf(await contributionCategories(tx, asked)),
      publishedAt: now.toISOString(),
    };
  });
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
    const row = await livePage(db, workspaceId, currentUser(request).id);
    return { page: row ? mineOf(row) : null, signing: keys.signer !== null };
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
      const userId = currentUser(request).id;
      const now = new Date();
      const slug = randomBytes(SLUG_BYTES).toString('base64url');
      const summary = await summaryOf(db, request, body, slug, issuer, now);
      const text = proofSignedText(summary);
      const signature = signProofText(signer.key, text);

      const row = await db.transaction(async (tx) => {
        // One publish at a time per person per workspace: the page before
        // goes, and the new one takes its place.
        await holdProofs(tx, workspaceId, userId);
        // Still a member: leaving while the summary was read takes pages down.
        if (!(await findMembership(tx, workspaceId, userId))) {
          throw ApiError.notFound('Workspace not found');
        }
        const replaced = await tx
          .update(publishedProofs)
          .set({ summary: null, signature: null, unpublishedAt: now })
          .where(
            and(
              eq(publishedProofs.workspaceId, workspaceId),
              eq(publishedProofs.userId, userId),
              isNull(publishedProofs.unpublishedAt),
            ),
          )
          .returning({ id: publishedProofs.id });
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
      const gone = await tx
        .update(publishedProofs)
        .set({ summary: null, signature: null, unpublishedAt: new Date() })
        .where(
          and(
            eq(publishedProofs.workspaceId, workspaceId),
            eq(publishedProofs.userId, userId),
            isNull(publishedProofs.unpublishedAt),
          ),
        )
        .returning({ id: publishedProofs.id });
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
   * was a page is not found; one taken down is gone.
   */
  serve(app, contracts['proofs.public'], {}, async (request, { params: { slug } }, reply) => {
    reply.headers(PUBLIC_HEADERS);
    if (!PROOF_SLUG.test(slug)) {
      await countRead(request, reply, 'miss');
      throw ApiError.notFound('No such page');
    }
    // The slug is the page's own key: unique across every workspace.
    const [row] = await db.select().from(publishedProofs).where(eq(publishedProofs.slug, slug));
    if (!row) {
      await countRead(request, reply, 'miss');
      throw ApiError.notFound('No such page');
    }
    await countRead(request, reply, pageBucket(slug));
    if (row.unpublishedAt || row.summary === null || row.signature === null) {
      throw new ApiError(410, 'proof_unpublished', 'This page was taken down');
    }
    return {
      summary: JSON.parse(row.summary) as ProofSummary,
      file: fileOf(row, row.summary, row.signature, issuer),
      listed: row.listed,
    };
  });

  const keyLimit = rateLimit({
    name: 'proof-keys',
    limit: KEY_READS_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => `network:${networkOf(request.ip)}`,
  });
  const document = proofKeysDocument(keys, issuer);
  serve(
    app,
    contracts['proofs.keys'],
    { preHandler: keyLimit },
    async (_request, _input, reply) => {
      reply.header('cache-control', 'public, max-age=300');
      return document;
    },
  );

  const checkLimit = rateLimit({
    name: 'proof-check',
    limit: CHECKS_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => `network:${networkOf(request.ip)}`,
  });
  serve(
    app,
    contracts['proofs.check'],
    { preHandler: checkLimit, bodyLimit: CHECK_BODY_MAX_BYTES },
    async (_request, { body }, reply) => {
      reply.header('cache-control', 'no-store');
      return checkFile(keys, body.file);
    },
  );
}

/**
 * Whether a file holds a summary one of the keys signed: the file's shape,
 * then its summary in canonical form and as a summary, then the signature
 * over those exact bytes.
 */
function checkFile(keys: ProofKeys, raw: unknown) {
  const file = contracts['proofs.public'].response.shape.file.safeParse(raw);
  if (!file.success) return { ok: false as const, reason: 'not_file' as const };
  const { summary: text, signature } = file.data;
  if (!isCanonicalJson(text)) return { ok: false as const, reason: 'not_canonical' as const };
  const summary = contracts['proofs.public'].response.shape.summary.safeParse(JSON.parse(text));
  if (!summary.success) return { ok: false as const, reason: 'not_summary' as const };
  const checked = checkProofText(keys, text, signature.keyId, signature.value);
  if (!checked.ok) return checked;
  return { ok: true as const, keyId: checked.keyId, summary: summary.data };
}
