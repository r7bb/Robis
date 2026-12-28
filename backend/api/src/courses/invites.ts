import {
  courseInstructors,
  courseTeams,
  holdLock,
  type Tx,
  type workspaceInvitations,
  workspaceMembers,
} from '@robis/database';
import type { Role } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { senderStillStands } from '../routes/invitation-helpers.ts';

/**
 * Invitations into a team a course made ("Form teams"). The instructor who
 * made the team has no seat in it, so their invitation stands on the
 * course instead: while the team is linked to the course and they still
 * teach it. Such an invitation only ever offers a member's place, and the
 * first person to join a team with no owner becomes its owner, so the team
 * is the students' own from the start.
 */

type Invitation = typeof workspaceInvitations.$inferSelect;

/**
 * The place someone accepting takes, or null when the invitation no longer
 * stands: its sender's word, or for a team a course made (with no inviter
 * in it), the course's.
 */
export async function joiningRole(tx: Tx, invitation: Invitation): Promise<Role | null> {
  if (await senderStillStands(tx, invitation)) return invitation.role;
  if (!(await courseInvitationStands(tx, invitation))) return null;
  return courseJoinRole(tx, invitation.workspaceId, invitation.role);
}

/** Whether the sender still stands behind this invitation as an instructor of the team's course. */
async function courseInvitationStands(tx: Tx, invitation: Invitation): Promise<boolean> {
  if (!invitation.invitedBy || invitation.role !== 'MEMBER') return false;
  const [row] = await tx
    .select({ one: sql<number>`1` })
    .from(courseTeams)
    .innerJoin(courseInstructors, eq(courseInstructors.courseId, courseTeams.courseId))
    .where(
      and(
        eq(courseTeams.workspaceId, invitation.workspaceId),
        eq(courseTeams.state, 'linked'),
        eq(courseInstructors.userId, invitation.invitedBy),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** The place someone joining a course's team takes: its owner's, if it has none yet. */
async function courseJoinRole(tx: Tx, workspaceId: string, offered: Role): Promise<Role> {
  await holdLock(tx, `course-team-owner:${workspaceId}`);
  const [owner] = await tx
    .select({ one: sql<number>`1` })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'OWNER')))
    .limit(1);
  return owner ? offered : 'OWNER';
}
