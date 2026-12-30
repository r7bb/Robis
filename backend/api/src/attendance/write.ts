import { type AuditActor, attendanceExpectations, recordAudit, type Tx } from '@robis/database';
import { eq } from 'drizzle-orm';

type Actor = AuditActor & { id: string };

/**
 * Set the workspace's attendance expectation (organization mode), a whole
 * percentage, or clear it with null, inside the caller's transaction, with
 * a `workspace.attendance_expectation_set` event. Asked for what is
 * already set, it changes nothing and records nothing. The route checks
 * who may (an owner or admin, never an agent) and that seats are offered.
 */
export async function setAttendanceExpectation(
  tx: Tx,
  actor: Actor,
  { workspaceId, expectation }: { workspaceId: string; expectation: number | null },
) {
  const [before] = await tx
    .select({ percent: attendanceExpectations.percent })
    .from(attendanceExpectations)
    .where(eq(attendanceExpectations.workspaceId, workspaceId))
    .for('update');
  if ((before?.percent ?? null) === expectation) return;
  if (expectation === null) {
    await tx
      .delete(attendanceExpectations)
      .where(eq(attendanceExpectations.workspaceId, workspaceId));
  } else {
    await tx
      .insert(attendanceExpectations)
      .values({ workspaceId, percent: expectation, updatedBy: actor.id })
      .onConflictDoUpdate({
        target: attendanceExpectations.workspaceId,
        set: { percent: expectation, updatedBy: actor.id, updatedAt: new Date() },
      });
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.attendance_expectation_set',
    payload: { percent: expectation },
  });
}
