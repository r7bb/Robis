import {
  type AuditActor,
  holdLock,
  noticeWindow,
  notify,
  recordAudit,
  risks,
  type Tx,
} from '@robis/database';
import { type NotificationChange, type RiskStatus, riskKey } from '@robis/shared';
import { and, eq, max } from 'drizzle-orm';
import { checkOwner } from '../decisions/write.ts';
import { lockRisk } from './store.ts';

/**
 * Adding risks to the register and changing them, each inside the
 * caller's transaction and in the trail. A risk's number is taken under a
 * lock per workspace, so two added at once never share one and a rollback
 * leaves no gap. Its owner must be a person in the workspace today; one
 * made owner by someone else is told.
 */

export type Writer = AuditActor & { id: string };

export type RiskFields = {
  title: string;
  description?: string | null;
  likelihood: number;
  impact: number;
  ownerId?: string | null;
  mitigation?: string | null;
  status?: RiskStatus;
  reviewOn?: string | null;
};

export type RiskChange = Readonly<Partial<RiskFields>>;

const numberLock = (workspaceId: string) => `risks:${workspaceId}`;

/** The workspace's next risk number; the caller holds the workspace's risk lock. */
async function nextNumber(tx: Tx, workspaceId: string): Promise<number> {
  const [{ top } = { top: 0 }] = await tx
    .select({ top: max(risks.number) })
    .from(risks)
    .where(eq(risks.workspaceId, workspaceId));
  return (top ?? 0) + 1;
}

type Told = { id: string; workspaceId: string; number: number; title: string };

/** Tell someone made owner of a risk by someone else; never the writer themselves. */
async function tellOwner(tx: Tx, writer: Writer, risk: Told, ownerId: string | null | undefined) {
  if (!ownerId || ownerId === writer.id) return;
  const change = 'risk_owner' satisfies NotificationChange;
  await notify(tx, [
    {
      userId: ownerId,
      workspaceId: risk.workspaceId,
      actorId: writer.id,
      kind: 'risk',
      entityType: 'risk',
      entityId: risk.id,
      // Handed back and forth within minutes, one notice; handed over again later, another.
      dedupeKey: `risk_owner:${risk.id}:${noticeWindow()}`,
      payload: { riskId: risk.id, riskKey: riskKey(risk.number), title: risk.title, change },
    },
  ]);
}

/** Add a risk to the register. Returns its id. */
export async function createRisk(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  input: RiskFields,
): Promise<string> {
  await holdLock(tx, numberLock(workspaceId));
  await checkOwner(tx, workspaceId, input.ownerId);
  const number = await nextNumber(tx, workspaceId);
  const status = input.status ?? 'open';
  const [made] = await tx
    .insert(risks)
    .values({
      workspaceId,
      number,
      title: input.title,
      description: input.description ?? null,
      likelihood: input.likelihood,
      impact: input.impact,
      ownerId: input.ownerId ?? null,
      mitigation: input.mitigation ?? null,
      status,
      reviewOn: input.reviewOn ?? null,
      createdBy: writer.id,
      closedAt: status === 'closed' ? new Date() : null,
    })
    .returning({ id: risks.id });
  if (!made) throw new Error('risks insert returned nothing');
  await recordAudit(tx, writer, {
    workspaceId,
    entityType: 'risk',
    entityId: made.id,
    eventType: 'risk.created',
    payload: { number, key: riskKey(number), title: input.title },
  });
  await tellOwner(
    tx,
    writer,
    { id: made.id, workspaceId, number, title: input.title },
    input.ownerId,
  );
  return made.id;
}

/**
 * When a risk was closed, after a change of status: kept while it stays
 * closed, now when it is closed, and cleared when it opens again.
 */
function closedAtAfter(before: { status: RiskStatus; closedAt: Date | null }, status: RiskStatus) {
  if (status !== 'closed') return null;
  return before.status === 'closed' ? before.closedAt : new Date();
}

/** Change a risk, any of its fields; its history is its `updated_at` and the trail. */
export async function updateRisk(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  riskId: string,
  change: RiskChange,
) {
  const before = await lockRisk(tx, workspaceId, riskId);
  await checkOwner(tx, workspaceId, change.ownerId);
  const status = change.status ?? before.status;
  const [after] = await tx
    .update(risks)
    .set({ ...change, closedAt: closedAtAfter(before, status), updatedAt: new Date() })
    .where(and(eq(risks.id, before.id), eq(risks.workspaceId, workspaceId)))
    .returning({ title: risks.title });
  const title = after?.title ?? before.title;
  await recordAudit(tx, writer, {
    workspaceId,
    entityType: 'risk',
    entityId: before.id,
    eventType: 'risk.updated',
    // Which fields, never the words themselves: those are on the risk.
    payload: {
      number: before.number,
      key: riskKey(before.number),
      title,
      fields: Object.keys(change).sort(),
    },
  });
  if (change.ownerId !== undefined && change.ownerId !== before.ownerId) {
    await tellOwner(tx, writer, { ...before, title }, change.ownerId);
  }
}
