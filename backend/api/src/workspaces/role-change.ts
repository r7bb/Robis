import {
  type AuditActor,
  recordAudit,
  type Tx,
  takeDownProofs,
  workspaceMembers,
} from '@robis/database';
import { can, type Role, seatToday } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { forgetCommitteeMembership } from '../committees/write.ts';
import { forgetProxies } from '../motions/proxy.ts';
import { forgetSignups } from '../signup-sheets/places.ts';
import { forgetSkillRatings } from '../skills/write.ts';

/**
 * One member's role changed, inside the caller's transaction, with all
 * that goes with it: a role that may not see its own record takes its
 * published pages down first (their lock before the membership row's, as
 * a publish takes them), a role that may no longer sign up gives up its
 * sign-up places, committee places, skill ratings and proxies for meetings not
 * yet started, and the change is written to the trail. The caller has checked who may make it.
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
    // The kept observer_since column may be set only on a guest's seat.
    .set(to === 'GUEST' ? { role: to } : { role: to, observerSince: null })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .returning({ role: workspaceMembers.role });
  if (!row) return null;
  // A role that may no longer sign up (a guest) gives up its places on
  // sign-up sheets, the waitlist moving up behind them: otherwise a place
  // would be held by someone who cannot leave it, or handed to them. Their
  // committee places and skill ratings go too, as a leaver's do, so none
  // waits to show again if they are made a member once more.
  if (!can(to, 'reimbursement:file') && can(from, 'reimbursement:file')) {
    await forgetSignups(tx, workspaceId, userId, seatToday());
    await forgetCommitteeMembership(tx, workspaceId, userId);
    await forgetSkillRatings(tx, workspaceId, userId);
    // A guest holds no voting seat: proxies they gave or hold for meetings
    // not yet started end, as a leaver's do.
    await forgetProxies(tx, workspaceId, userId);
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
