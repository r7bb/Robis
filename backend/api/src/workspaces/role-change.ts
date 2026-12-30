import {
  type AuditActor,
  courseConsents,
  recordAudit,
  type Tx,
  takeDownProofs,
  workspaceMembers,
} from '@robis/database';
import { can, type Role, seatToday } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { forgetSignups } from '../signup-sheets/places.ts';

/**
 * One member's role changed, inside the caller's transaction, with all
 * that goes with it: a role that may not see its own record takes its
 * published pages down first (their lock before the membership row's, as
 * a publish takes them), only a guest stays a course team's observer, an
 * answer to course mode given in the old role is asked again, a role that
 * may no longer sign up gives up its sign-up places, and the change is
 * written to the trail. The caller has checked who may make it.
 * Null when they are not a member here.
 */
export async function writeRoleChange(
  tx: Tx,
  actor: AuditActor,
  change: { workspaceId: string; userId: string; username: string; from: Role; to: Role },
): Promise<{ role: Role } | null> {
  const { workspaceId, userId, from, to } = change;
  if (!can(to, 'contribution:read_own')) await takeDownProofs(tx, userId, workspaceId);
  const [row] = await tx
    .update(workspaceMembers)
    // Only a guest observes (D5): anyone made more stops in the same change.
    .set(to === 'GUEST' ? { role: to } : { role: to, observerSince: null })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .returning({ role: workspaceMembers.role });
  if (!row) return null;
  // A role that may no longer sign up (a guest) gives up its places on
  // sign-up sheets, the waitlist moving up behind them: otherwise a place
  // would be held by someone who cannot leave it, or handed to them.
  if (!can(to, 'reimbursement:file') && can(from, 'reimbursement:file')) {
    await forgetSignups(tx, workspaceId, userId, seatToday());
  }
  // Their answer to course mode was given in the old role: asked again in
  // the new one (D5), and a guest made member never brings one along.
  if (from !== to) {
    await tx
      .delete(courseConsents)
      .where(and(eq(courseConsents.workspaceId, workspaceId), eq(courseConsents.userId, userId)));
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'member',
    entityId: userId,
    eventType: 'member.role_changed',
    payload: { from, to },
    personal: { subjectId: userId, fields: { username: change.username } },
  });
  return row;
}
