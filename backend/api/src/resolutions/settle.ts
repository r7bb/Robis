import {
  type AuditActor,
  type Database,
  decisions,
  notify,
  recordAudit,
  resolutionSeats,
  resolutions,
  seatHolders,
  type Tx,
} from '@robis/database';
import {
  DECISION_TITLE_MAX,
  decisionKey,
  type Locale,
  motionDecisionTitle,
  type NotificationChange,
  type ResolutionCounts,
  type ResolutionState,
  resolutionExcerpt,
  resolutionOutcome,
  resolutionResultLine,
  resolutionStateAtClose,
} from '@robis/shared';
import { and, asc, eq, lte } from 'drizzle-orm';
import { decideDecision, proposeDecision } from '../decisions/write.ts';
import { moverStill } from '../motions/adopt.ts';
import type { ResolutionRow, Viewer } from './store.ts';

/**
 * Settling a written resolution, inside the caller's transaction with the
 * row held: passed, it becomes a decided decision through the same writes
 * as any decision, with the resolution as its source; failed or lapsed,
 * it is kept as it is. The holders of its seats, and whoever proposed it,
 * are told how it ended. A resolution past its closing time lapses when it
 * is next read or answered: no worker sweep is needed for a count that
 * can only be read through the API.
 */

/** Robis itself, for a resolution that lapses at its closing time. */
const ROBIS: AuditActor = { id: null, kind: 'system' };

/** The words an event or a notice names a resolution by: its opening, enough to find it. */
export const excerptOf = resolutionExcerpt;

/** One step in a resolution's trail. */
export function resolutionEvent(
  tx: Tx,
  actor: AuditActor,
  row: Pick<ResolutionRow, 'id' | 'workspaceId' | 'text'>,
  { eventType, ...payload }: { eventType: string } & Record<string, unknown>,
) {
  return recordAudit(tx, actor, {
    workspaceId: row.workspaceId,
    entityType: 'resolution',
    entityId: row.id,
    eventType,
    payload: { excerpt: excerptOf(row.text), ...payload },
  });
}

/** The answers of a resolution's fixed seats. */
function answersOf(tx: Tx, row: Pick<ResolutionRow, 'id' | 'workspaceId'>) {
  return tx
    .select({
      seatId: resolutionSeats.seatId,
      answer: resolutionSeats.answer,
      declared: resolutionSeats.declared,
    })
    .from(resolutionSeats)
    .where(
      and(
        eq(resolutionSeats.workspaceId, row.workspaceId),
        eq(resolutionSeats.resolutionId, row.id),
      ),
    );
}

type Outcome = Extract<NotificationChange, `resolution_${string}`>;

/**
 * Tell people about a resolution: those holding its seats today, and for
 * how it ended its proposer too, never whoever just acted.
 */
export async function tellAbout(
  tx: Tx,
  row: ResolutionRow,
  told: { change: Outcome; actorId: string | null; today: string; decisionId?: string },
) {
  const fixed = await answersOf(tx, row);
  const holders = await seatHolders(
    tx,
    row.workspaceId,
    told.today,
    fixed.map((seat) => seat.seatId),
  );
  const people = new Set(
    [...holders.values()].flatMap((holder) => (holder.userId ? [holder.userId] : [])),
  );
  if (told.change !== 'resolution_open' && row.proposedBy) people.add(row.proposedBy);
  if (told.actorId) people.delete(told.actorId);
  await notify(
    tx,
    [...people].map((userId) => ({
      userId,
      workspaceId: row.workspaceId,
      actorId: told.actorId,
      kind: 'meeting',
      entityType: 'resolution',
      entityId: row.id,
      dedupeKey: `resolution:${row.id}:${told.change}`,
      payload: {
        resolutionId: row.id,
        title: excerptOf(row.text),
        change: told.change,
        ...(told.decisionId ? { decisionId: told.decisionId } : {}),
      },
    })),
  );
}

/** A passed resolution as a decided decision, owned by its proposer while still a member. */
async function asDecision(
  tx: Tx,
  actor: AuditActor & { id: string },
  ask: { row: ResolutionRow; viewer: Viewer; counts: ResolutionCounts; locale: Locale },
) {
  const { row, viewer } = ask;
  const reader = { id: viewer.id, role: viewer.role, agent: false };
  const id = await proposeDecision(
    tx,
    row.workspaceId,
    { actor, reader, agent: false },
    {
      title: motionDecisionTitle(row.text, DECISION_TITLE_MAX),
      statement: row.text,
      rationale: resolutionResultLine(row.rule, ask.counts, ask.locale),
      ownerId: await moverStill(tx, row.workspaceId, row.proposedBy),
      sources: [{ kind: 'resolution', refId: row.id }],
    },
  );
  // The seats' consent is the authority, so whoever gave the last answer decides it.
  await decideDecision(tx, row.workspaceId, id, actor, reader, { byVote: true });
  const [made] = await tx
    .select({ number: decisions.number })
    .from(decisions)
    .where(and(eq(decisions.id, id), eq(decisions.workspaceId, row.workspaceId)));
  return { id, key: decisionKey(made!.number) };
}

/** Mark it settled in `state`, naming the decision it became when it passed. */
function closeAs(tx: Tx, row: ResolutionRow, state: ResolutionState, decisionId: string | null) {
  return tx
    .update(resolutions)
    .set({ state, closedAt: new Date(), decisionId })
    .where(and(eq(resolutions.id, row.id), eq(resolutions.workspaceId, row.workspaceId)));
}

/**
 * After an answer or a declaration: settle the resolution if its outcome
 * is now clear, passed (as a decision) or failed. Returns its state.
 */
export async function settleIfDecided(
  tx: Tx,
  actor: AuditActor & { id: string },
  ctx: { row: ResolutionRow; viewer: Viewer; locale: Locale; today: string },
): Promise<ResolutionState> {
  const { row } = ctx;
  const { outcome, counts } = resolutionOutcome(row.rule, await answersOf(tx, row));
  if (outcome === 'open') return 'open';
  const said = { counts: { ...counts } };
  if (outcome === 'failed') {
    await closeAs(tx, row, 'failed', null);
    await resolutionEvent(tx, actor, row, { eventType: 'resolution.failed', ...said });
    await tellAbout(tx, row, { change: 'resolution_failed', actorId: actor.id, today: ctx.today });
    return 'failed';
  }
  const decision = await asDecision(tx, actor, { ...ctx, counts });
  await closeAs(tx, row, 'passed', decision.id);
  await resolutionEvent(tx, actor, row, {
    eventType: 'resolution.passed',
    ...said,
    decisionId: decision.id,
    key: decision.key,
  });
  await tellAbout(tx, row, {
    change: 'resolution_passed',
    actorId: actor.id,
    today: ctx.today,
    decisionId: decision.id,
  });
  return 'passed';
}

/**
 * A resolution held open past its closing time, settled as it stood: by
 * then it can only have failed or lapsed, as a pass settles at once.
 */
export async function settleAtClose(tx: Tx, row: ResolutionRow, today: string) {
  const fixed = await answersOf(tx, row);
  const state = resolutionStateAtClose(row.rule, fixed);
  if (state === 'passed') return;
  await closeAs(tx, row, state, null);
  await resolutionEvent(tx, ROBIS, row, { eventType: `resolution.${state}`, atClose: true });
  await tellAbout(tx, row, { change: `resolution_${state}`, actorId: null, today });
}

/** Whether a resolution's closing time has come. */
export const pastClosing = (row: ResolutionRow, now: Date) =>
  row.closesAt.getTime() <= now.getTime();

/**
 * Settle every open resolution of the workspace whose closing time has
 * come, each in its own short transaction with the row held. One already
 * held by an answer under way is skipped: that answer settles it.
 */
export async function settleDue(db: Database, workspaceId: string, today: string, now: Date) {
  const due = await db
    .select({ id: resolutions.id })
    .from(resolutions)
    .where(
      and(
        eq(resolutions.workspaceId, workspaceId),
        eq(resolutions.state, 'open'),
        lte(resolutions.closesAt, now),
      ),
    )
    .orderBy(asc(resolutions.closesAt));
  for (const { id } of due) {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(resolutions)
        .where(and(eq(resolutions.id, id), eq(resolutions.workspaceId, workspaceId)))
        .for('update', { skipLocked: true });
      if (row?.state === 'open' && pastClosing(row, now)) await settleAtClose(tx, row, today);
    });
  }
  return due.length;
}
