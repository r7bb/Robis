import {
  type AuditActor,
  type Executor,
  recordAudit,
  serviceHoursGoals,
  type Tx,
} from '@robis/database';
import { eq } from 'drizzle-orm';

/**
 * The workspace's service hours goal (organization mode): the approved
 * hours, in whole hours, each member is asked to reach in a term. Every
 * reader of the record and of the welcome brief reads it; only an owner or
 * admin sets it, which the route checks.
 */

type Actor = AuditActor & { id: string };

/** The workspace's service hours goal, in whole hours; null when none is set. */
export async function goalOf(db: Executor, workspaceId: string): Promise<number | null> {
  const [row] = await db
    .select({ hours: serviceHoursGoals.hours })
    .from(serviceHoursGoals)
    .where(eq(serviceHoursGoals.workspaceId, workspaceId));
  return row?.hours ?? null;
}

/**
 * Set the workspace's service hours goal, in whole hours, or clear it with
 * null, inside the caller's transaction, with a
 * `workspace.service_hours_goal_set` event. Asked for what is already set,
 * it changes nothing and records nothing. The route checks who may (an
 * owner or admin, never an agent) and that seats are offered.
 */
export async function setServiceHoursGoal(
  tx: Tx,
  actor: Actor,
  { workspaceId, hours }: { workspaceId: string; hours: number | null },
) {
  const [before] = await tx
    .select({ hours: serviceHoursGoals.hours })
    .from(serviceHoursGoals)
    .where(eq(serviceHoursGoals.workspaceId, workspaceId))
    .for('update');
  if ((before?.hours ?? null) === hours) return;
  if (hours === null) {
    await tx.delete(serviceHoursGoals).where(eq(serviceHoursGoals.workspaceId, workspaceId));
  } else {
    await tx
      .insert(serviceHoursGoals)
      .values({ workspaceId, hours, updatedBy: actor.id })
      .onConflictDoUpdate({
        target: serviceHoursGoals.workspaceId,
        set: { hours, updatedBy: actor.id, updatedAt: new Date() },
      });
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.service_hours_goal_set',
    payload: { hours },
  });
}
