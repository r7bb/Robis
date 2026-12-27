import { createHash } from 'node:crypto';
import {
  auditEvents,
  decisionOptions,
  decisions,
  type Executor,
  eventHashHolds,
} from '@robis/database';
import { type DecisionConfidence, type DecisionOptionWords, decisionContent } from '@robis/shared';
import { and, asc, desc, eq } from 'drizzle-orm';

/** The words a decided decision commits to. */
export type DecidedWords = {
  title: string;
  statement: string;
  rationale: string | null;
  confidence: DecisionConfidence;
  options: readonly DecisionOptionWords[];
};

/** SHA-256, in hex, of a decision's canonical words (`decisionContent`). */
export function decisionContentHash(words: DecidedWords): string {
  return createHash('sha256').update(decisionContent(words), 'utf8').digest('hex');
}

/** A decision's words as they are stored now, options in their order. */
export async function storedWords(
  db: Executor,
  workspaceId: string,
  decisionId: string,
): Promise<(DecidedWords & { contentHash: string | null; decidedAt: Date | null }) | null> {
  const [row] = await db
    .select({
      title: decisions.title,
      statement: decisions.statement,
      rationale: decisions.rationale,
      confidence: decisions.confidence,
      contentHash: decisions.contentHash,
      decidedAt: decisions.decidedAt,
    })
    .from(decisions)
    .where(and(eq(decisions.id, decisionId), eq(decisions.workspaceId, workspaceId)));
  if (!row) return null;
  const options = await db
    .select({
      position: decisionOptions.position,
      label: decisionOptions.label,
      chosen: decisionOptions.chosen,
      reason: decisionOptions.reason,
    })
    .from(decisionOptions)
    .where(
      and(eq(decisionOptions.decisionId, decisionId), eq(decisionOptions.workspaceId, workspaceId)),
    )
    .orderBy(asc(decisionOptions.position));
  return { ...row, options };
}

export type DecisionVerification = {
  state: 'proposed' | 'intact' | 'changed' | 'event_altered' | 'event_missing';
  event: { id: string; seq: number; at: Date } | null;
};

/**
 * Whether a decided decision still says what was decided.
 *
 * Its words are hashed again from the rows as they stand and compared
 * with the hash the latest `decision.decided` audit event holds; that
 * event is checked against its own stored hash, so the event cannot have
 * been rewritten to match either. A change made in the database behind
 * the app's back, to the statement, the reasons or any option, shows as
 * `changed` and names the event it no longer matches. The row's own copy
 * of the hash is not trusted for this: it could be rewritten with the
 * words. Null for a decision not in this workspace.
 */
export async function verifyDecision(
  db: Executor,
  workspaceId: string,
  decisionId: string,
): Promise<DecisionVerification | null> {
  const words = await storedWords(db, workspaceId, decisionId);
  if (!words) return null;
  if (!words.decidedAt) return { state: 'proposed', event: null };
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'decision'),
        eq(auditEvents.entityId, decisionId.toLowerCase()),
        eq(auditEvents.eventType, 'decision.decided'),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  if (!event) return { state: 'event_missing', event: null };
  const named = { id: event.id, seq: event.seq, at: event.createdAt };
  if (!eventHashHolds(event)) return { state: 'event_altered', event: named };
  const recorded = hashIn(event.payload);
  const now = decisionContentHash(words);
  return { state: recorded !== null && recorded === now ? 'intact' : 'changed', event: named };
}

/** The content hash a `decision.decided` payload holds, or null when it holds none. */
function hashIn(payload: string): string | null {
  try {
    const parsed = JSON.parse(payload) as { contentHash?: unknown };
    return typeof parsed.contentHash === 'string' ? parsed.contentHash : null;
  } catch {
    return null;
  }
}
