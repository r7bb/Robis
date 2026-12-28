import {
  type Database,
  type publishedProofs,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  canonicalZone,
  contracts,
  PROOF_ALGORITHM,
  PROOF_FILE_FORMAT,
  PROOF_FORMAT,
  PROOF_KEYS_PATH,
  PROOF_VERSION,
  type ProofFile,
  type ProofSummary,
  periodBounds,
  proofCategoriesOf,
  withoutBidi,
} from '@robis/shared';
import { and, count, eq, ne } from 'drizzle-orm';
import type { Asked } from '../contribution/items.ts';
import { contributionCategories } from '../contribution/record.ts';
import { ApiError } from '../errors.ts';
import { inSnapshot, periodOf } from '../routes/contribution.ts';

/**
 * What a proof of work page is made of: the summary to sign, read from
 * one snapshot of the record, and the file a stored page offers.
 */

type Row = typeof publishedProofs.$inferSelect;

/** The downloadable file for a stored page. */
export function fileOf(row: Row, summary: string, signature: string, issuer: string): ProofFile {
  return {
    format: PROOF_FILE_FORMAT,
    version: PROOF_VERSION,
    summary,
    signature: { algorithm: PROOF_ALGORITHM, keyId: row.keyId, value: signature },
    keys: `${issuer}${PROOF_KEYS_PATH}`,
  };
}

export type SummaryAsk = {
  workspaceId: string;
  userId: string;
  period: { from: string; to: string; timeZone: string };
  slug: string;
  issuer: string;
  now: Date;
};

/**
 * The summary to sign, read from one snapshot of the record as it is now:
 * names without direction controls, and how many people (not guests, not
 * agents) were in the workspace, never who. Checked against the summary's
 * own schema before it is signed, so nothing signed fails to read back.
 */
export async function summaryOf(db: Database, ask: SummaryAsk): Promise<ProofSummary> {
  const { workspaceId, userId } = ask;
  const timeZone = canonicalZone(ask.period.timeZone);
  if (!timeZone) throw ApiError.badRequest('That is not a time zone', 'bad_time_zone');
  const { from, to } = periodOf(ask.period, timeZone);
  const asked: Asked = {
    workspaceId,
    subjectId: userId,
    viewerId: userId,
    from,
    to,
    timeZone,
    ...periodBounds(from, to, timeZone),
  };
  const summary = await inSnapshot(db, async (tx) => {
    const [person] = await tx
      .select({ name: users.name, username: users.username })
      .from(users)
      .where(eq(users.id, userId));
    const [workspace] = await tx
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    const [people] = await tx
      .select({ n: count() })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          ne(workspaceMembers.role, 'GUEST'),
          eq(users.kind, 'human'),
        ),
      );
    if (!person || !workspace) throw ApiError.notFound('Workspace not found');
    return {
      format: PROOF_FORMAT,
      version: PROOF_VERSION,
      issuer: ask.issuer,
      slug: ask.slug,
      person: {
        name: withoutBidi(person.name),
        username: person.username === null ? null : withoutBidi(person.username),
      },
      workspace: { name: withoutBidi(workspace.name), members: people?.n ?? 0 },
      period: { from, to, timeZone },
      categories: proofCategoriesOf(await contributionCategories(tx, asked)),
      publishedAt: ask.now.toISOString(),
    };
  });
  if (!contracts['proofs.public'].response.shape.summary.safeParse(summary).success) {
    throw new ApiError(
      422,
      'proof_not_valid',
      'This summary cannot be published: a name in it is too long.',
    );
  }
  return summary;
}
