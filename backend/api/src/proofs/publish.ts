import { randomBytes } from 'node:crypto';
import {
  type AuditActor,
  type Database,
  holdProofs,
  publishedProofs,
  recordAudit,
  type Tx,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, proofSignedText } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type ProofKeys, signProofText } from './signing.ts';
import { summaryOf } from './summary.ts';

/**
 * Publishing a proof of work page and the admins' switch for them, as the
 * routes and the demo data both make them: the summary read, signed and
 * stored with its audit event; and the switch turned, with every page
 * taken down when it goes off. Who may ask is the caller's to check.
 */

/** Bytes of randomness in a page's address. */
const SLUG_BYTES = 16;

export type ProofRow = typeof publishedProofs.$inferSelect;

export const offHere = () =>
  new ApiError(
    403,
    'proof_off_here',
    'This workspace’s admins have turned proof of work pages off.',
  );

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
export function takeDownPages(tx: Tx, workspaceId: string, now: Date, userId?: string) {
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

export type ProofAsk = {
  workspaceId: string;
  /** Whose record, and who publishes it: a person publishes only their own. */
  actor: AuditActor & { id: string };
  period: { from: string; to: string; timeZone: string };
  listed: boolean;
  signer: NonNullable<ProofKeys['signer']>;
  issuer: string;
  now: Date;
};

/**
 * Publish a page: the summary read from one snapshot of the record now,
 * signed, and stored in place of the person's page before, at a new
 * address. The summary is read outside any transaction of the caller's,
 * so call it once what it reads is committed.
 */
export async function publishProof(db: Database, ask: ProofAsk): Promise<ProofRow> {
  const { workspaceId, actor, signer, now } = ask;
  const userId = actor.id;
  const slug = randomBytes(SLUG_BYTES).toString('base64url');
  const summary = await summaryOf(db, {
    workspaceId,
    userId,
    period: ask.period,
    slug,
    issuer: ask.issuer,
    now,
  });
  const text = proofSignedText(summary);
  const signature = signProofText(signer.key, text);

  return db.transaction(async (tx) => {
    // One publish at a time per person per workspace: the page before
    // goes, and the new one takes its place.
    await holdProofs(tx, workspaceId, userId);
    await assertStillMay(tx, workspaceId, userId);
    const replaced = await takeDownPages(tx, workspaceId, now, userId);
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
        listed: ask.listed,
        publishedAt: now,
      })
      .returning();
    // The period and the choices, never the address: the address is the secret.
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'member',
      entityId: userId,
      eventType: 'proof.published',
      payload: {
        from: summary.period.from,
        to: summary.period.to,
        listed: ask.listed,
        replaced: replaced.length > 0,
      },
    });
    return saved!;
  });
}

/**
 * The admins' switch: whether members may publish pages naming this
 * workspace. Off takes every page here down, as tombstones, in the same
 * change; a publish under way holds the workspace row and is seen.
 */
export async function setProofPages(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  enabled: boolean,
) {
  const [row] = await tx
    .update(workspaces)
    .set({ proofPagesEnabled: enabled, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id });
  if (!row) throw ApiError.notFound('Workspace not found');
  const gone = enabled ? [] : await takeDownPages(tx, workspaceId, new Date());
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.proof_pages_enabled',
    payload: { enabled, takenDown: gone.length },
  });
}
