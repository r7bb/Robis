import { createHash } from 'node:crypto';
import {
  type AuditActor,
  decisionDissents,
  type Executor,
  recordAudit,
  type Tx,
  users,
} from '@robis/database';
import {
  DECISION_DISSENT_PER_PERSON,
  type DecisionDissentKind,
  type DecisionState,
  decisionKey,
  dissentContent,
} from '@robis/shared';
import { and, asc, count, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/** Dissent a decision's page shows at most: far more than any one gathers. */
const DISSENT_SHOWN = 200;

/** SHA-256, in hex, of a dissent's canonical words (`dissentContent`). */
function dissentHash(dissent: { kind: DecisionDissentKind; body: string }): string {
  return createHash('sha256').update(dissentContent(dissent), 'utf8').digest('hex');
}

/**
 * A decision's dissent, oldest first, with who wrote each, except to a
 * course's observer, who reads decisions without who made them. The caller
 * has already found the decision readable to whoever asks (`decisionIn`).
 */
export async function dissentOf(
  db: Executor,
  workspaceId: string,
  decisionId: string,
  { observer = false }: { observer?: boolean } = {},
) {
  const rows = await db
    .select({
      id: decisionDissents.id,
      kind: decisionDissents.kind,
      body: decisionDissents.body,
      authorId: decisionDissents.authorId,
      authorName: users.name,
      createdAt: decisionDissents.createdAt,
    })
    .from(decisionDissents)
    .leftJoin(users, eq(users.id, decisionDissents.authorId))
    .where(
      and(
        eq(decisionDissents.workspaceId, workspaceId),
        eq(decisionDissents.decisionId, decisionId),
      ),
    )
    .orderBy(asc(decisionDissents.createdAt), asc(decisionDissents.id))
    .limit(DISSENT_SHOWN);
  return rows.map((row) =>
    observer
      ? { ...row, authorId: null, authorName: null, authorHidden: true }
      : { ...row, authorName: row.authorName ?? null, authorHidden: false },
  );
}

/**
 * Record an objection or a concern on a decision the caller holds locked,
 * in its transaction: refused once replaced, or past the limit one person
 * has on one decision; then the row, and the `decision.dissent_added` event
 * with a hash of its words, so a change made later shows. The words stay on
 * the row, out of the trail: the event says which kind and commits to them.
 */
export async function recordDissent(
  tx: Tx,
  actor: AuditActor & { id: string },
  decision: { workspaceId: string; id: string; number: number; state: DecisionState },
  input: { kind: DecisionDissentKind; body: string },
): Promise<void> {
  if (decision.state !== 'proposed' && decision.state !== 'decided') {
    throw ApiError.conflict(
      'This decision was replaced; record it on the one that replaced it',
      'decision_replaced',
    );
  }
  const [mine] = await tx
    .select({ n: count() })
    .from(decisionDissents)
    .where(
      and(
        eq(decisionDissents.workspaceId, decision.workspaceId),
        eq(decisionDissents.decisionId, decision.id),
        eq(decisionDissents.authorId, actor.id),
      ),
    );
  if ((mine?.n ?? 0) >= DECISION_DISSENT_PER_PERSON) {
    throw ApiError.conflict(
      `You have recorded ${DECISION_DISSENT_PER_PERSON} on this decision already`,
      'dissent_limit',
    );
  }
  const [made] = await tx
    .insert(decisionDissents)
    .values({
      decisionId: decision.id,
      workspaceId: decision.workspaceId,
      authorId: actor.id,
      kind: input.kind,
      body: input.body,
    })
    .returning({ id: decisionDissents.id });
  await recordAudit(tx, actor, {
    workspaceId: decision.workspaceId,
    entityType: 'decision',
    entityId: decision.id,
    eventType: 'decision.dissent_added',
    payload: {
      number: decision.number,
      key: decisionKey(decision.number),
      kind: input.kind,
      dissentId: made!.id,
      contentHash: dissentHash(input),
    },
  });
}
